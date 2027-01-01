//! Updates from Nook's own releases on GitHub: look, download, verify, and hand over to the installer, which closes
//! Nook, replaces it and starts it again.
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::Path;
use std::process::Command;
use std::time::{Duration, Instant};

use nook_core::update::{parse, Release, Stage, Status, FILES, LATEST};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager};

use crate::commands::{run, Reply};
use crate::log::{warn, OrWarn};
use crate::nook::{emit, Nook};
use crate::{lock, net};

const FIRST_LOOK: Duration = Duration::from_secs(20);
const EVERY: Duration = Duration::from_secs(6 * 60 * 60);
const AFTER_FAILURE: Duration = Duration::from_secs(30 * 60);

/// Given by the installer to the Nook it starts. The second one also opens the app's window.
pub const UPDATED: &str = "--updated";
pub const UPDATED_OPEN: &str = "--updated-open";

/// Lets the Windows test play GitHub. Only this PC itself can take that part.
fn source() -> (String, String) {
    const LOCAL: &str = "http://127.0.0.1:";
    match std::env::var("NOOK_UPDATE_URL") {
        Ok(url) if url.starts_with(LOCAL) => (url, LOCAL.into()),
        _ => (LATEST.into(), FILES.into()),
    }
}

pub struct Updater {
    status: Status,
    found: Option<Release>,
}

impl Updater {
    pub fn new() -> Self {
        let updated = std::env::args().any(|a| a == UPDATED || a == UPDATED_OPEN);
        Updater { status: Status { current: env!("CARGO_PKG_VERSION"), updated, ..Status::default() }, found: None }
    }
}

fn change(app: &AppHandle, nook: &Nook, f: impl FnOnce(&mut Updater)) {
    let status = {
        let mut updater = lock(&nook.tools.updater);
        f(&mut updater);
        updater.status.clone()
    };
    emit(app, "update", status);
}

/// Claims the work for the caller. False while an update is already being looked for or installed.
fn begin(app: &AppHandle, nook: &Nook, stage: Stage) -> bool {
    let mut free = false;
    change(app, nook, |u| {
        free = matches!(u.status.stage, Stage::Idle | Stage::Available);
        if free {
            u.status.stage = stage;
            u.status.progress = 0.0;
            u.status.error = None;
        }
    });
    free
}

fn look() -> Result<Option<Release>, String> {
    let (latest, files) = source();
    match net::release(&latest) {
        Ok(body) => parse(&body, env!("CARGO_PKG_VERSION"), &files).map_err(String::from),
        // No release has been made yet.
        Err(ureq::Error::StatusCode(404)) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

/// True if GitHub answered. Only someone who asked is told about a failure.
fn check(app: &AppHandle, nook: &Nook, asked: bool) -> bool {
    if !begin(app, nook, Stage::Checking) {
        return true;
    }
    let found = look();
    let ok = found.is_ok();
    change(app, nook, |u| {
        match found {
            Ok(found) => {
                u.status.version = found.as_ref().map(|r| r.version.clone());
                u.status.notes = found.as_ref().map(|r| r.notes.clone()).unwrap_or_default();
                u.found = found;
            }
            Err(e) => {
                warn("look for updates", e);
                u.status.error = asked.then(|| "Could not look for updates. Are you online?".into());
            }
        }
        u.status.stage = if u.found.is_some() { Stage::Available } else { Stage::Idle };
    });
    ok
}

/// Saves the installer under its final name only when it is exactly the file GitHub has.
fn fetch(release: &Release, folder: &Path, mut progress: impl FnMut(f64)) -> Result<std::path::PathBuf, String> {
    let text = |e: std::io::Error| e.to_string();
    let _ = fs::remove_dir_all(folder);
    fs::create_dir_all(folder).map_err(text)?;
    let part = folder.join("Nook-Setup.tmp");
    let mut file = File::create(&part).map_err(text)?;
    let mut from = net::installer(&release.url).map_err(|e| e.to_string())?.take(release.bytes + 1);
    let (mut hash, mut done, mut buffer) = (Sha256::new(), 0u64, vec![0; 64 << 10]);
    loop {
        let n = from.read(&mut buffer).map_err(text)?;
        if n == 0 {
            break;
        }
        hash.update(&buffer[..n]);
        file.write_all(&buffer[..n]).map_err(text)?;
        done += n as u64;
        progress(done as f64 / release.bytes as f64);
    }
    file.sync_all().map_err(text)?;
    drop(file);
    let sha256: String = hash.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if done != release.bytes || sha256 != release.sha256 {
        let _ = fs::remove_file(&part);
        return Err("the file is not the one that was released".into());
    }
    let setup = folder.join("Nook-Setup.exe");
    fs::rename(&part, &setup).map_err(text)?;
    Ok(setup)
}

fn install(app: &AppHandle, nook: &Nook) {
    let Some(release) = lock(&nook.tools.updater).found.clone() else { return };
    if !begin(app, nook, Stage::Downloading) {
        return;
    }
    let mut told = Instant::now();
    let folder = nook.tools.update_dir();
    let done = fetch(&release, &folder, |progress| {
        if told.elapsed() > Duration::from_millis(150) {
            told = Instant::now();
            change(app, nook, |u| u.status.progress = progress.min(1.0));
        }
    })
    .and_then(|setup| {
        change(app, nook, |u| u.status.stage = Stage::Installing);
        nook.store.flush();
        let open = app.get_webview_window("main").is_some_and(|m| m.is_visible().unwrap_or(false));
        // A progress bar and no questions, then start again. The installer asks this Nook to quit first.
        Command::new(setup)
            .args(["/P", "/R", "/UPDATE", "/ARGS", if open { UPDATED_OPEN } else { UPDATED }])
            .spawn()
            .map_err(|e| e.to_string())
    });
    let failed = match done {
        Ok(mut setup) => {
            // Nook is normally gone long before this returns.
            let end = setup.wait().map_or_else(|e| e.to_string(), |s| s.to_string());
            format!("the installer ended with {end}")
        }
        Err(e) => e,
    };
    warn("update", failed);
    change(app, nook, |u| {
        u.status.stage = Stage::Available;
        u.status.error = Some("The update did not work. Nook is unchanged, so you can try again.".into());
    });
}

pub struct Watcher {
    next: Instant,
    cleaned: bool,
}

impl Default for Watcher {
    fn default() -> Self {
        Watcher { next: Instant::now() + FIRST_LOOK, cleaned: false }
    }
}

impl Watcher {
    pub fn step(&mut self, app: &AppHandle, nook: &Nook) {
        if Instant::now() < self.next {
            return;
        }
        if !self.cleaned && lock(&nook.tools.updater).status.stage == Stage::Idle {
            // Not at the very start, when the installer that started this version is still ending.
            self.cleaned = true;
            clean(&nook.tools.update_dir());
        }
        if !nook.store.settings().updates {
            return;
        }
        self.next = Instant::now() + if check(app, nook, false) { EVERY } else { AFTER_FAILURE };
    }
}

/// Removes the installer that started this version.
fn clean(folder: &Path) {
    if folder.exists() {
        fs::remove_dir_all(folder).or_warn("remove old installer");
    }
}

#[tauri::command(async)]
pub fn update_get(app: AppHandle) -> Status {
    lock(&crate::nook::of(&app).tools.updater).status.clone()
}

#[tauri::command]
pub async fn update_check(app: AppHandle) -> Reply<()> {
    run(app, |app, nook| {
        check(app, nook, true);
    })
    .await
}

#[tauri::command]
pub async fn update_install(app: AppHandle) -> Reply<()> {
    run(app, install).await
}
