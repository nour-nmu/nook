//! Downloads through the user's own yt-dlp. Nook never fetches or updates the program itself.
use std::env;
use std::io::{BufRead, BufReader, Read};
use std::os::windows::io::AsRawHandle;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::OnceLock;
use std::time::{Duration, Instant};

use nook_core::ytdlp::{args, host, is_web_url, parse_error, parse_line, Download, Line};
use tauri::AppHandle;
use windows::core::Owned;
use windows::Win32::Foundation::HANDLE;
use windows::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation, SetInformationJobObject,
    JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
};
use windows::Win32::System::Threading::CREATE_NO_WINDOW;

use crate::commands::{run, Reply};
use crate::lock;
use crate::log::{warn, OrWarn};
use crate::native::known;
use crate::nook::{self, emit, Nook};

const PROGRAM: &str = "yt-dlp.exe";
const REPORT_GAP: Duration = Duration::from_millis(200);

/// PATH, then where WinGet puts links, then Nook's own folder.
fn find_program(nook: &Nook) -> Option<PathBuf> {
    let path = env::var_os("PATH").unwrap_or_default();
    let mut folders: Vec<PathBuf> = env::split_paths(&path).filter(|p| p.is_absolute()).collect();
    folders.extend(known::local_app_data().map(|d| d.join("Microsoft\\WinGet\\Links")));
    folders.push(nook.tools.data_dir.join("bin"));
    folders.into_iter().map(|f| f.join(PROGRAM)).find(|p| p.is_file())
}

/// A job that ends yt-dlp and its ffmpeg together with Nook, even after a crash.
fn tie_to_nook(child: &Child) {
    struct Job(Owned<HANDLE>);
    // SAFETY: a job handle may be used from any thread.
    unsafe impl Send for Job {}
    // SAFETY: as above.
    unsafe impl Sync for Job {}
    static JOB: OnceLock<Option<Job>> = OnceLock::new();
    let job = JOB.get_or_init(|| {
        let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
        limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        let size = size_of_val(&limits) as u32;
        // SAFETY: `limits` matches the information class and its size.
        unsafe {
            let job = Owned::new(CreateJobObjectW(None, None).or_warn("create job")?);
            SetInformationJobObject(*job, JobObjectExtendedLimitInformation, (&raw const limits).cast(), size)
                .or_warn("limit job")?;
            Some(Job(job))
        }
    });
    if let Some(job) = job {
        // SAFETY: both handles are alive.
        unsafe { AssignProcessToJobObject(*job.0, HANDLE(child.as_raw_handle())) }.or_warn("tie download to Nook");
    }
}

/// Runs to the end and returns what went wrong, if anything did.
fn download(nook: &Nook, args: &[String], mut on_line: impl FnMut(Line)) -> Result<(), String> {
    let program = find_program(nook).ok_or("yt-dlp is not installed")?;
    let mut child = Command::new(program)
        .args(args)
        .env("PYTHONIOENCODING", "utf-8")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .creation_flags(CREATE_NO_WINDOW.0)
        .spawn()
        .map_err(|e| e.to_string())?;
    tie_to_nook(&child);

    // Read both pipes at once: a full one would stop the program.
    let errors = child
        .stderr
        .take()
        .map(|pipe| std::thread::spawn(move || lines(pipe).filter_map(|line| parse_error(&line)).last()));
    if let Some(pipe) = child.stdout.take() {
        lines(pipe).filter_map(|line| parse_line(&line)).for_each(&mut on_line);
    }
    let status = child.wait().map_err(|e| e.to_string())?;
    let error = errors.and_then(|e| e.join().ok()).flatten();
    if status.success() {
        return Ok(());
    }
    Err(error.unwrap_or_else(|| "The download stopped".into()))
}

/// Lines even when a title is not valid UTF-8.
fn lines(pipe: impl Read) -> impl Iterator<Item = String> {
    BufReader::new(pipe).split(b'\n').map_while(Result::ok).map(|l| String::from_utf8_lossy(&l).into_owned())
}

/// Changes one download and tells the UI, unless `quiet`.
fn update(app: &AppHandle, nook: &Nook, id: u32, quiet: bool, change: impl FnOnce(&mut Download)) {
    let mut all = lock(&nook.tools.downloads);
    if let Some(d) = all.iter_mut().find(|d| d.id == id) {
        change(d);
    }
    if !quiet {
        emit(app, "downloads", &*all);
    }
}

#[tauri::command]
pub async fn download_ready(app: AppHandle) -> Reply<bool> {
    run(app, |_, nook| find_program(nook).is_some()).await
}

#[tauri::command]
pub async fn downloads_get(app: AppHandle) -> Reply<Vec<Download>> {
    run(app, |_, nook| lock(&nook.tools.downloads).clone()).await
}

#[tauri::command]
pub async fn download_start(app: AppHandle, url: String, audio_only: bool, premiere: bool) -> Reply<u32> {
    let url = url.trim().to_owned();
    if !is_web_url(&url) {
        return Err("Only web addresses can be downloaded".into());
    }
    run(app, move |app, nook| {
        let folder = known::downloads().ok_or("There is no Downloads folder")?;
        let id = {
            let mut all = lock(&nook.tools.downloads);
            let id = all.len() as u32 + 1;
            all.insert(0, Download::new(id, host(&url)));
            emit(app, "downloads", &*all);
            id
        };
        let args = args(&url, &folder.to_string_lossy(), audio_only, premiere);
        let app = app.clone();
        std::thread::spawn(move || {
            let nook = nook::of(&app);
            let mut reported = Instant::now();
            let result = download(&nook, &args, |line| {
                let quiet = matches!(line, Line::Percent(_)) && reported.elapsed() < REPORT_GAP;
                if !quiet {
                    reported = Instant::now();
                }
                update(&app, &nook, id, quiet, |d| d.apply(line));
            });
            let error = result.err().inspect(|e| warn("download", e));
            update(&app, &nook, id, false, |d| d.finish(error));
        });
        Ok(id)
    })
    .await?
}
