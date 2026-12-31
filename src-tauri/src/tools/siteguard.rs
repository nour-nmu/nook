//! Focus guard: closes distracting browser tabs while a focus session runs.
use std::time::Instant;

use nook_core::siteguard::{is_browser, matching_site, RateLimit};
use serde::Serialize;
use tauri::AppHandle;
use windows::Win32::UI::Input::KeyboardAndMouse::{VK_CONTROL, VK_W};

use crate::native::{input, process, window};
use crate::nook::{emit, Nook};

#[derive(Clone, Serialize)]
struct Closed<'a> {
    site: &'a str,
}

#[derive(Default)]
pub struct Watcher {
    limit: RateLimit,
}

impl Watcher {
    pub fn step(&mut self, app: &AppHandle, nook: &Nook) {
        let settings = nook.store.settings();
        if settings.guard_until.is_none_or(|end| end <= super::now_ms()) || !self.limit.allows(Instant::now()) {
            return;
        }
        let hwnd = window::foreground();
        let find = || matching_site(&window::title(hwnd), &settings.guard_sites);
        if find().is_none() || !process::path(window::pid(hwnd)).is_some_and(|p| is_browser(&p)) {
            return;
        }
        // Ctrl+W with another key held means something else, such as closing the whole window.
        if input::modifier_down() {
            return;
        }
        // Looking up the process took a moment. The keys go to whatever is in front, so check that again last.
        let Some(site) = find().filter(|_| window::foreground() == hwnd) else { return };
        input::chord(&[VK_CONTROL, VK_W]);
        self.limit.used(Instant::now());
        emit(app, "guard", Closed { site });
    }
}
