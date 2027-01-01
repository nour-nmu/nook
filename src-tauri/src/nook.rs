//! Shared state and the background loop helper.
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use nook_core::geom::Rect;
use nook_core::media::Media;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use crate::log::OrWarn;
use crate::native::apps::{Apps, Looks};
use crate::native::desktop::Host;
use crate::native::window;
use crate::store::Store;
use crate::tools::Tools;

/// One of the transparent windows, as seen by the threads that move, show and hit-test it.
pub struct Surface {
    pub label: &'static str,
    hwnd: AtomicIsize,
    /// Set once the page has registered its hit rects, so it is known to be running.
    pub ready: AtomicBool,
    /// Counts page starts. Whatever a page was told before belongs to an older one.
    pub loads: AtomicU32,
    pub rects: Mutex<Vec<Rect>>,
}

impl Surface {
    const fn new(label: &'static str) -> Self {
        Surface {
            label,
            hwnd: AtomicIsize::new(0),
            ready: AtomicBool::new(false),
            loads: AtomicU32::new(0),
            rects: Mutex::new(Vec::new()),
        }
    }

    pub fn set_hwnd(&self, hwnd: isize) {
        self.ready.store(false, Ordering::Release);
        crate::lock(&self.rects).clear();
        self.hwnd.store(hwnd, Ordering::Release);
    }

    pub fn raw_hwnd(&self) -> isize {
        self.hwnd.load(Ordering::Acquire)
    }

    /// The window, if it still exists.
    pub fn hwnd(&self) -> Option<isize> {
        Some(self.raw_hwnd()).filter(|h| window::exists(*h))
    }
}

pub struct Nook {
    pub store: Store,
    pub wallpaper: Surface,
    pub desktop: Surface,
    pub overlay: Surface,
    pub search: Surface,
    pub wallpaper_host: Mutex<Option<Host>>,
    /// Last foreground window that was not one of the surfaces.
    pub foreground: AtomicIsize,
    pub media: Mutex<Option<Media>>,
    pub apps: Mutex<Apps>,
    pub looks: Looks,
    pub tools: Tools,
    pub closing: AtomicBool,
}

impl Nook {
    pub fn new(store: Store, tools: Tools) -> Self {
        Nook {
            store,
            wallpaper: Surface::new("wallpaper"),
            desktop: Surface::new("desktop"),
            overlay: Surface::new("overlay"),
            search: Surface::new("search"),
            wallpaper_host: Mutex::new(None),
            foreground: AtomicIsize::new(0),
            media: Mutex::new(None),
            apps: Mutex::new(Apps::default()),
            looks: Looks::default(),
            tools,
            closing: AtomicBool::new(false),
        }
    }

    pub fn surface(&self, label: &str) -> Option<&Surface> {
        [&self.wallpaper, &self.desktop, &self.overlay, &self.search].into_iter().find(|s| s.label == label)
    }

    pub fn is_surface(&self, hwnd: isize) -> bool {
        hwnd != 0 && [&self.wallpaper, &self.desktop, &self.overlay, &self.search].iter().any(|s| s.raw_hwnd() == hwnd)
    }

    pub fn foreground(&self) -> isize {
        self.foreground.load(Ordering::Relaxed)
    }
}

pub fn of(app: &AppHandle) -> Arc<Nook> {
    app.state::<Arc<Nook>>().inner().clone()
}

/// Sends an event to every window.
pub fn emit(app: &AppHandle, event: &str, payload: impl Serialize + Clone) {
    app.emit(event, payload).or_warn(event);
}

pub fn emit_to(app: &AppHandle, label: &str, event: &str, payload: impl Serialize + Clone) {
    app.emit_to(label, event, payload).or_warn(event);
}

/// Runs `step` on its own thread until Nook quits. A panic costs one step, not the feature.
pub fn every(app: &AppHandle, pause: Duration, mut step: impl FnMut(&AppHandle, &Nook) + Send + 'static) {
    let app = app.clone();
    let nook = of(&app);
    std::thread::spawn(move || {
        while !nook.closing.load(Ordering::Acquire) {
            let ok = catch_unwind(AssertUnwindSafe(|| step(&app, &nook))).is_ok();
            std::thread::sleep(if ok { pause } else { Duration::from_secs(2) });
        }
    });
}
