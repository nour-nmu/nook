//! The search window, its Alt+Space shortcut and the file index behind it.
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use nook_core::geom::PxRect;
use nook_core::search::{self as core, icon_key, item_for, FileKind, Hit, Item};
use nook_core::ytdlp::is_web_url;
use tauri::AppHandle;
use windows::core::{Interface, HSTRING};
use windows::Win32::UI::Input::KeyboardAndMouse::{RegisterHotKey, UnregisterHotKey, MOD_ALT, MOD_NOREPEAT, VK_SPACE};
use windows::Win32::UI::Shell::{
    BHID_EnumItems, IEnumShellItems, ILCreateFromPathW, ILFree, IShellItem, SHCreateItemFromParsingName,
    SHOpenFolderAndSelectItems, SIGDN_NORMALDISPLAY, SIGDN_PARENTRELATIVEPARSING,
};
use windows::Win32::UI::WindowsAndMessaging::{
    MsgWaitForMultipleObjects, PeekMessageW, SetForegroundWindow, MSG, PM_REMOVE, QS_ALLINPUT, WM_HOTKEY,
};

use crate::commands::{run, Reply};
use crate::lock;
use crate::log::{warn, OrWarn};
use crate::native::apps::shell_open;
use crate::native::{com, icons, input, known, surface, window};
use crate::nook::{self, emit_to, Nook};

const WIDTH: f64 = 720.0;
const HEIGHT: f64 = 480.0;
const STALE: Duration = Duration::from_secs(120);
const FIRST_INDEX_WAIT: Duration = Duration::from_millis(1500);
const APPS_FOLDER: &str = "shell:AppsFolder\\";

#[derive(Default)]
struct Listing {
    apps: Vec<Item>,
    files: Vec<Item>,
}

#[derive(Default)]
pub struct Index {
    listing: Mutex<Option<(Arc<Listing>, Instant)>>,
    building: AtomicBool,
    icons: Mutex<HashMap<String, Option<String>>>,
    /// When the window was last opened, and whether it has had the focus since.
    opened: Mutex<Option<(Instant, bool)>>,
}

impl Index {
    fn current(&self) -> Option<Arc<Listing>> {
        lock(&self.listing).as_ref().map(|(l, _)| l.clone())
    }

    /// Lists apps first, since that is quick, and then the files.
    fn build(&self) {
        let mut apps = core::start_menu(&known::start_menu());
        apps.extend(com::sta(store_apps).or_warn("list Store apps").unwrap_or_default());
        core::dedupe_by_name(&mut apps);
        if self.current().is_none() {
            *lock(&self.listing) = Some((Arc::new(Listing { apps: apps.clone(), files: Vec::new() }), Instant::now()));
        }
        let files = core::index(&known::personal());
        *lock(&self.listing) = Some((Arc::new(Listing { apps, files }), Instant::now()));
    }

    fn icon(&self, item: &Item) -> Option<String> {
        let key = icon_key(item);
        if let Some(icon) = lock(&self.icons).get(&key) {
            return icon.clone();
        }
        let icon = icons::load(&item.path);
        lock(&self.icons).insert(key, icon.clone());
        icon
    }

    fn hits<'a>(&self, items: impl IntoIterator<Item = &'a Item>) -> Vec<Hit> {
        com::sta(|| items.into_iter().map(|i| i.hit(self.icon(i))).collect())
    }
}

/// Refreshes the index in the background unless it is recent or already being built.
fn refresh(app: &AppHandle) {
    let nook = nook::of(app);
    let index = &nook.tools.index;
    let fresh = lock(&index.listing).as_ref().is_some_and(|(_, at)| at.elapsed() < STALE);
    if fresh || index.building.swap(true, Ordering::AcqRel) {
        return;
    }
    std::thread::spawn({
        let nook = nook.clone();
        move || {
            struct Done(Arc<Nook>);
            impl Drop for Done {
                fn drop(&mut self) {
                    self.0.tools.index.building.store(false, Ordering::Release);
                }
            }
            Done(nook).0.tools.index.build();
        }
    });
}

/// Apps that have no Start menu shortcut because they come from the Store.
fn store_apps() -> windows::core::Result<Vec<Item>> {
    let mut found = Vec::new();
    // SAFETY: standard shell enumeration. The names are freed once each by `text`.
    unsafe {
        let text = |item: &IShellItem, kind| {
            let raw = item.GetDisplayName(kind).ok()?;
            let text = raw.to_string().ok();
            windows::Win32::System::Com::CoTaskMemFree(Some(raw.0.cast()));
            text
        };
        let folder: IShellItem = SHCreateItemFromParsingName(&HSTRING::from("shell:AppsFolder"), None)?;
        let items: IEnumShellItems = folder.BindToHandler(None, &BHID_EnumItems)?;
        loop {
            let mut next = [None];
            if items.Next(&mut next, None).is_err() {
                break;
            }
            let [Some(item)] = &next else { break };
            let Ok(item) = item.cast::<IShellItem>() else { continue };
            if let (Some(name), Some(id)) = (text(&item, SIGDN_NORMALDISPLAY), text(&item, SIGDN_PARENTRELATIVEPARSING))
            {
                // Everything else in this folder is a classic app with a shortcut.
                if is_store_id(&id) {
                    found.push(Item::new(format!("{APPS_FOLDER}{id}"), name, FileKind::App));
                }
            }
        }
    }
    Ok(found)
}

/// `Name_publisher!App`
fn is_store_id(id: &str) -> bool {
    id.contains('!') && id.chars().all(|c| c.is_ascii_alphanumeric() || "._-!".contains(c))
}

/// Owns the global shortcut. All steps run on one thread, which is where Windows delivers it.
#[derive(Default)]
pub struct Hotkey {
    registered: bool,
    retry_at: Option<Instant>,
}

const HOTKEY_ID: i32 = 1;

impl Hotkey {
    pub fn step(&mut self, app: &AppHandle, nook: &Nook) {
        let want = nook.store.settings().search && !nook.store.is_first_run();
        if want && !self.registered && self.retry_at.is_none_or(|t| Instant::now() >= t) {
            // SAFETY: registers for this thread. Dropped by Windows when the thread ends.
            let result = unsafe { RegisterHotKey(None, HOTKEY_ID, MOD_ALT | MOD_NOREPEAT, VK_SPACE.0.into()) };
            self.registered = result.or_warn("Alt+Space is taken by another program").is_some();
            self.retry_at = Some(Instant::now() + Duration::from_secs(10));
            refresh(app);
        } else if !want && self.registered {
            // SAFETY: registered above on this thread.
            let _ = unsafe { UnregisterHotKey(None, HOTKEY_ID) };
            self.registered = false;
            self.retry_at = None;
        }
        let mut message = MSG::default();
        // SAFETY: waits with a limit and reads this thread's own queue.
        unsafe {
            MsgWaitForMultipleObjects(None, false, 250, QS_ALLINPUT);
            while PeekMessageW(&mut message, None, 0, 0, PM_REMOVE).as_bool() {
                if message.message == WM_HOTKEY {
                    toggle(app, nook);
                }
            }
        }
    }
}

fn toggle(app: &AppHandle, nook: &Nook) {
    let Some(hwnd) = nook.search.hwnd() else { return };
    if window::is_visible(hwnd) {
        return hide(nook);
    }
    let Some(monitor) = input::cursor().and_then(window::work_area_at) else { return };
    // The first call can move the window to a monitor with another scale, which changes the size it needs.
    for _ in 0..2 {
        surface::fit(hwnd, &place(&monitor, window::scale(hwnd)));
    }
    *lock(&nook.tools.index.opened) = Some((Instant::now(), false));
    surface::show(hwnd, true);
    // SAFETY: our own window. The shortcut gave this process the right to take the focus.
    let _ = unsafe { SetForegroundWindow(window::handle(hwnd)) };
    emit_to(app, "search", "search-open", ());
    refresh(app);
}

/// Horizontally centred, starting a sixth of the way down.
fn place(area: &PxRect, scale: f64) -> PxRect {
    let (w, h) = ((WIDTH * scale).round() as i32, (HEIGHT * scale).round() as i32);
    let left = area.left + (area.width() - w) / 2;
    let top = area.top + area.height() / 6;
    PxRect { left, top, right: left + w, bottom: top + h }
}

fn hide(nook: &Nook) {
    *lock(&nook.tools.index.opened) = None;
    if let Some(hwnd) = nook.search.hwnd() {
        surface::show(hwnd, false);
    }
}

/// Hides the window once something else has the focus. Called on every keeper step.
pub fn hide_on_blur(nook: &Nook, foreground: isize) {
    let blurred = {
        let mut opened = lock(&nook.tools.index.opened);
        let Some((at, focused)) = opened.as_mut() else { return };
        *focused |= foreground == nook.search.raw_hwnd();
        // Without the focus at first, give Windows a moment to hand it over.
        foreground != nook.search.raw_hwnd() && (*focused || at.elapsed() > Duration::from_millis(800))
    };
    if blurred {
        hide(nook);
    }
}

#[tauri::command]
pub async fn hide_search(app: AppHandle) -> Reply<()> {
    run(app, |_, nook| hide(nook)).await
}

#[tauri::command]
pub async fn search(app: AppHandle, query: String, kind: Option<FileKind>) -> Reply<Vec<Hit>> {
    run(app, move |app, nook| {
        let index = &nook.tools.index;
        if index.current().is_none() {
            refresh(app);
        }
        let deadline = Instant::now() + FIRST_INDEX_WAIT;
        let listing = loop {
            let listing = index.current();
            let complete = listing.as_ref().is_some_and(|l| !l.files.is_empty());
            if complete || !index.building.load(Ordering::Acquire) || Instant::now() >= deadline {
                break listing.unwrap_or_default();
            }
            std::thread::sleep(Duration::from_millis(25));
        };
        index.hits(core::find(&listing.apps, &listing.files, &query, kind))
    })
    .await
}

#[tauri::command]
pub async fn file_info(app: AppHandle, paths: Vec<String>) -> Reply<Vec<Hit>> {
    run(app, move |_, nook| {
        let items: Vec<Item> = paths.iter().filter_map(|p| existing(p)).filter_map(|p| item_for(&p)).collect();
        nook.tools.index.hits(&items)
    })
    .await
}

/// Absolute paths only: a relative one would depend on where Nook was started, and everything else is not a file.
fn existing(path: &str) -> Option<PathBuf> {
    Some(PathBuf::from(path)).filter(|p| p.is_absolute() && p.exists())
}

#[tauri::command]
pub async fn open_path(app: AppHandle, path: String) -> Reply<()> {
    run(app, move |_, _| {
        let is_app = path.strip_prefix(APPS_FOLDER).is_some_and(is_store_id);
        let result = if is_web_url(&path) || is_app {
            com::sta(|| shell_open(&path, None))
        } else if let Some(file) = existing(&path) {
            com::sta(|| shell_open(&path, file.parent()))
        } else {
            return warn("open", "not a file or web address");
        };
        result.or_warn("open");
    })
    .await
}

#[tauri::command]
pub async fn reveal_path(app: AppHandle, path: String) -> Reply<()> {
    run(app, move |_, _| {
        let Some(file) = existing(&path) else { return };
        com::sta(|| select_in_explorer(&file)).or_warn("show in Explorer");
    })
    .await
}

fn select_in_explorer(file: &Path) -> windows::core::Result<()> {
    input::claim_foreground();
    // SAFETY: the item list is freed after use, and null is checked.
    unsafe {
        let item = ILCreateFromPathW(&HSTRING::from(file.as_os_str()));
        if item.is_null() {
            return Err(windows::core::Error::from_thread());
        }
        let result = SHOpenFolderAndSelectItems(item, None, 0);
        ILFree(Some(item));
        result
    }
}
