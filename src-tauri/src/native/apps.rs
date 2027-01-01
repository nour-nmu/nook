//! Running and pinned apps: listing, focusing and launching.
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use nook_core::apps::{
    app_key, build_list, display_name, file_name, file_stem, folder_version, is_launchable, is_versioned_folder,
    manifest_app_id, package_family, package_folder, App, Pinned,
};
use windows::core::{Interface, Result, BOOL, HSTRING, PCWSTR, PWSTR};
use windows::Win32::Foundation::{ERROR_SUCCESS, HWND, LPARAM};
use windows::Win32::Storage::Packaging::Appx::{GetPackagePathByFullName, GetPackagesByPackageFamily};
use windows::Win32::System::Com::{CoCreateInstance, IPersistFile, CLSCTX_INPROC_SERVER, STGM_READ};
use windows::Win32::UI::Shell::{IShellLinkW, ShellExecuteExW, ShellLink, SEE_MASK_NOASYNC, SHELLEXECUTEINFOW};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumChildWindows, GetAncestor, SetForegroundWindow, ShowWindowAsync, GA_ROOTOWNER, SW_MINIMIZE, SW_RESTORE,
    SW_SHOWNORMAL,
};

use super::{com, icons, input, process, window};
use crate::lock;
use crate::log::OrWarn;
use crate::nook::Nook;

/// Caches so that a refresh costs little more than walking the window list.
#[derive(Default)]
pub struct Apps {
    /// (window, process) to executable. The process id guards against recycled window handles.
    paths: HashMap<(isize, u32), String>,
    /// Pinned path to identity.
    keys: HashMap<String, String>,
    list: Vec<App>,
}

/// Name and icon of any executable or shortcut. Loading one can take a while, so that happens outside the lock.
#[derive(Default)]
pub struct Looks(Mutex<HashMap<String, (String, Option<String>)>>);

impl Looks {
    pub fn get(&self, path: &str) -> (String, Option<String>) {
        if let Some(found) = lock(&self.0).get(path).cloned() {
            return found;
        }
        let name = if is_link(path) {
            file_stem(path).to_owned()
        } else {
            display_name(path, process::description(path).as_deref())
        };
        let icon = com::sta(|| store_app_id(path).and_then(|id| icons::load(&id)).or_else(|| icons::load(path)));
        lock(&self.0).insert(path.to_owned(), (name.clone(), icon.clone()));
        (name, icon)
    }

    /// Icons can fail while the shell is still starting. Called when the UI asks for a fresh list.
    pub fn retry_missing_icons(&self) {
        lock(&self.0).retain(|_, (_, icon)| icon.is_some());
    }
}

/// The current list of pinned and running apps.
pub fn refresh(nook: &Nook) -> Vec<App> {
    let pinned = nook.store.settings().pinned;
    let (pinned, running, active) = lock(&nook.apps).survey(&pinned, nook.foreground());
    let list = build_list(&pinned, &running, active.as_deref(), |p| nook.looks.get(p));
    lock(&nook.apps).list.clone_from(&list);
    list
}

impl Apps {
    fn path_of(&mut self, hwnd: isize) -> Option<String> {
        let id = (hwnd, window::pid(hwnd));
        if let Some(path) = self.paths.get(&id) {
            return Some(path.clone());
        }
        let mut path = process::path(id.1)?;
        if file_name(&path).eq_ignore_ascii_case("ApplicationFrameHost.exe") {
            path = hosted_process(hwnd, id.1).and_then(process::path)?;
        }
        self.paths.insert(id, path.clone());
        Some(path)
    }

    fn key_of_pinned(&mut self, path: &str) -> String {
        if let Some(key) = self.keys.get(path) {
            return key.clone();
        }
        let target = is_link(path).then(|| com::sta(|| link_target(path))).flatten();
        let key = app_key(target.as_deref().unwrap_or(path));
        self.keys.insert(path.to_owned(), key.clone());
        key
    }

    /// Pinned apps, running executables and the active one. `foreground` is the last foreground window that was not one
    /// of our surfaces.
    fn survey(&mut self, pinned: &[String], foreground: isize) -> (Vec<Pinned>, Vec<String>, Option<String>) {
        let mut running: Vec<String> = window::apps().iter().filter_map(|h| self.path_of(*h)).collect();
        // A steady order, since the window list changes with every focus.
        running.sort_by_key(|p| file_name(p).to_lowercase());
        self.paths.retain(|(hwnd, _), _| window::exists(*hwnd));
        let pinned = pinned.iter().map(|p| Pinned { path: p.clone(), key: self.key_of_pinned(p) }).collect();
        (pinned, running, self.active_key(foreground))
    }

    fn active_key(&mut self, foreground: isize) -> Option<String> {
        // SAFETY: accepts any value.
        let root = unsafe { GetAncestor(window::handle(foreground), GA_ROOTOWNER) }.0 as isize;
        if root == 0 || !window::is_visible(root) || window::is_minimised(root) {
            return None;
        }
        self.path_of(root).map(|p| app_key(&p))
    }

    /// Focuses the app's front-most window, minimises it when it is already active, or launches the app.
    pub fn activate(&mut self, path: &str, pinned: &[String], foreground: isize) {
        let is_pinned = pinned.iter().any(|p| p == path);
        if !is_pinned && !self.list.iter().any(|a| a.path == path) {
            return crate::log::warn("activate", "unknown app");
        }
        let key = if is_pinned { self.key_of_pinned(path) } else { app_key(path) };
        let mut windows = window::apps();
        windows.retain(|h| self.path_of(*h).is_some_and(|p| app_key(&p) == key));

        let front = windows.iter().copied().find(|h| !window::is_minimised(*h));
        let Some(target) = front.or(windows.first().copied()) else {
            if is_launchable(path) {
                com::sta(|| launch(path)).or_warn("launch");
            }
            return;
        };
        if front.is_some() && self.active_key(foreground).as_ref() == Some(&key) {
            // SAFETY: accepts any value.
            let _ = unsafe { ShowWindowAsync(window::handle(target), SW_MINIMIZE) };
        } else {
            focus(target);
        }
    }
}

/// Brings another app's window to the front, restoring it if needed.
pub fn focus(hwnd: isize) {
    let h = window::handle(hwnd);
    // SAFETY: plain calls; a stale handle only makes them fail.
    unsafe {
        if window::is_minimised(hwnd) {
            let _ = ShowWindowAsync(h, SW_RESTORE);
        }
        input::claim_foreground();
        let _ = SetForegroundWindow(h);
    }
}

fn is_link(path: &str) -> bool {
    path.to_ascii_lowercase().ends_with(".lnk")
}

/// A UWP window belongs to a shared host process; the app itself owns a child of it.
fn hosted_process(hwnd: isize, host: u32) -> Option<u32> {
    struct Search {
        host: u32,
        found: Option<u32>,
    }
    unsafe extern "system" fn visit(child: HWND, search: LPARAM) -> BOOL {
        // SAFETY: `search` is the value below, alive for the whole enumeration.
        let search = unsafe { &mut *(search.0 as *mut Search) };
        search.found = Some(window::pid(child.0 as isize)).filter(|p| *p != 0 && *p != search.host);
        search.found.is_none().into()
    }
    let mut search = Search { host, found: None };
    // SAFETY: only calls back during this call.
    let _ = unsafe { EnumChildWindows(Some(window::handle(hwnd)), Some(visit), LPARAM(&raw mut search as isize)) };
    search.found
}

fn link_target(path: &str) -> Option<String> {
    let mut buf = [0u16; 1024];
    // SAFETY: standard shell link reading; the slice carries its length and the find data is optional.
    unsafe {
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).ok()?;
        link.cast::<IPersistFile>().ok()?.Load(&HSTRING::from(path), STGM_READ).ok()?;
        link.GetPath(&mut buf, std::ptr::null_mut(), 0).ok()?;
    }
    let len = buf.iter().position(|c| *c == 0)?;
    Some(String::from_utf16_lossy(&buf[..len])).filter(|p| !p.is_empty())
}

/// Install folder of the current version of a Store package.
fn package_dir(family: &str) -> Option<PathBuf> {
    let family = HSTRING::from(family);
    let (mut count, mut len) = (0u32, 0u32);
    // SAFETY: each API is called twice, first for the sizes and then with buffers of those sizes.
    unsafe {
        let _ = GetPackagesByPackageFamily(&family, &mut count, None, &mut len, None);
        if count == 0 {
            return None;
        }
        let mut names = vec![PWSTR::null(); count as usize];
        let mut text = vec![0u16; len as usize];
        let text_ptr = Some(PWSTR(text.as_mut_ptr()));
        let ok = GetPackagesByPackageFamily(&family, &mut count, Some(names.as_mut_ptr()), &mut len, text_ptr);
        if ok != ERROR_SUCCESS {
            return None;
        }
        let name = PCWSTR(names.first()?.0);
        let mut len = 0;
        let _ = GetPackagePathByFullName(name, &mut len, None);
        let mut dir = vec![0u16; len as usize];
        let ok = GetPackagePathByFullName(name, &mut len, Some(PWSTR(dir.as_mut_ptr())));
        (ok == ERROR_SUCCESS).then(|| String::from_utf16_lossy(dir.strip_suffix(&[0]).unwrap_or(&dir)).into())
    }
}

/// Store apps cannot be started by path. This is their name in the shell's apps folder.
fn store_app_id(path: &str) -> Option<String> {
    let family = package_family(package_folder(path)?)?;
    let manifest = fs::read_to_string(package_dir(&family)?.join("AppxManifest.xml")).ok()?;
    Some(format!("shell:AppsFolder\\{family}!{}", manifest_app_id(&manifest, path)?))
}

/// Self-updating apps leave their old version folder. Finds the same executable in the newest one.
fn moved_to(path: &Path) -> Option<PathBuf> {
    let (dir, exe) = (path.parent()?, path.file_name()?);
    if !is_versioned_folder(dir.file_name()?.to_str()?) {
        return None;
    }
    fs::read_dir(dir.parent()?)
        .ok()?
        .flatten()
        .filter_map(|e| e.file_name().into_string().ok().map(|name| (name, e.path().join(exe))))
        .filter(|(name, exe)| is_versioned_folder(name) && exe.is_file())
        .max_by_key(|(name, _)| folder_version(name))
        .map(|(_, exe)| exe)
}

fn launch(path: &str) -> Result<()> {
    let file = Path::new(path);
    match store_app_id(path) {
        Some(id) => shell_open(&id, None),
        None => {
            let file = if file.exists() { file.to_owned() } else { moved_to(file).unwrap_or_else(|| file.to_owned()) };
            shell_open(&file.to_string_lossy(), file.parent())
        }
    }
}

/// What double-clicking `target` would do, Windows' own error messages included. Call inside `com::sta`.
pub fn shell_open(target: &str, dir: Option<&Path>) -> Result<()> {
    shell_run(target, "", dir)
}

/// The same with arguments.
pub fn shell_run(target: &str, args: &str, dir: Option<&Path>) -> Result<()> {
    let (target, args) = (HSTRING::from(target), HSTRING::from(args));
    let dir = dir.map(|d| HSTRING::from(d.as_os_str()));
    let mut info = SHELLEXECUTEINFOW {
        cbSize: size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOASYNC,
        lpFile: PCWSTR(target.as_ptr()),
        lpParameters: PCWSTR(args.as_ptr()),
        lpDirectory: dir.as_ref().map_or(PCWSTR::null(), |d| PCWSTR(d.as_ptr())),
        nShow: SW_SHOWNORMAL.0,
        ..Default::default()
    };
    input::claim_foreground();
    // SAFETY: the strings outlive the call, and NOASYNC finishes the work before it returns.
    unsafe { ShellExecuteExW(&mut info) }
}
