//! The other background loops: pointer, apps and media.
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

use nook_core::apps::App;
use nook_core::geom::{click_through, hits, point_to_css, Press};
use nook_core::media::changed;
use serde::Serialize;
use tauri::AppHandle;

use crate::keeper::{self, Keeper};
use crate::lock;
use crate::log::{warn, OrWarn};
use crate::native::backdrop::{self, Backdrop};
use crate::native::media::Reader;
use crate::native::{apps, input, surface, window};
use crate::nook::{emit, emit_to, every, Nook};

/// 60 Hz. The standard library sleeps on a high-resolution timer, so this is not rounded up to the system tick.
const FRAME: Duration = Duration::from_micros(16_667);

/// How many looks are skipped while the mouse rests.
const RESTING: u8 = 5;

/// The cat and the notch need to know where the pointer is, but not at every frame.
const REPORT: Duration = Duration::from_millis(33);

pub fn start(app: &AppHandle) {
    let mut keeper = Keeper::default();
    every(app, keeper::STEP, move |app, nook| keeper.step(app, nook));

    let mut pointer = Pointer::default();
    every(app, FRAME, move |app, nook| pointer.step(app, nook));

    let mut shown: Vec<App> = Vec::new();
    every(app, Duration::from_millis(400), move |app, nook| step_apps(app, nook, &mut shown));

    let mut shown = None;
    every(app, Duration::from_secs(2), move |app, nook| step_backdrop(app, nook, &mut shown));

    let mut reader = Reader::default();
    every(app, Duration::from_millis(500), move |app, nook| step_media(app, nook, &mut reader));
}

#[derive(Clone, Copy, Serialize)]
struct Point {
    x: f64,
    y: f64,
}

#[derive(Default)]
struct Pointer {
    sent: Option<(i32, i32)>,
    sent_at: Option<Instant>,
    held: bool,
    /// Where the pointer was at the last look, and how many looks it has been skipped since.
    at: (i32, i32),
    skipped: u8,
    /// Whether the overlay was under the pointer when the button went down.
    on_overlay: bool,
}

impl Pointer {
    /// Lets clicks through everywhere except over the rects the page registered, and reports movement.
    fn step(&mut self, app: &AppHandle, nook: &Nook) {
        let visible = [&nook.desktop, &nook.overlay].map(|s| s.hwnd().filter(|h| window::is_visible(*h)));
        if visible == [None, None] {
            return std::thread::sleep(Duration::from_millis(150));
        }
        let Some(cursor) = input::cursor() else { return };
        let held = input::button_down();
        // While the mouse rests only the page can change what is under it, and that can wait a moment.
        if cursor == self.at && held == self.held && self.skipped < RESTING {
            self.skipped += 1;
            return;
        }
        (self.at, self.skipped) = (cursor, 0);
        let pressed = held && !self.held;
        self.held = held;
        for (surface, hwnd) in [&nook.desktop, &nook.overlay].into_iter().zip(visible) {
            let Some(hwnd) = hwnd else { continue };
            let Some(origin) = window::origin(hwnd) else { continue };
            let point = point_to_css(cursor, origin, window::scale(hwnd));
            let now = surface::is_click_through(hwnd);
            let over = hits(&lock(&surface.rects), point);
            let is_overlay = surface.label == "overlay";
            if is_overlay && pressed {
                self.on_overlay = over && !now;
            }
            let press = match held {
                false => Press::None,
                // Only the overlay takes drops, so only there a drag from elsewhere matters.
                true if is_overlay && !self.on_overlay => Press::Foreign,
                true => Press::Own,
            };
            let next = click_through(now, over, press);
            if next != now {
                surface::set_click_through(hwnd, next);
            }
            let due = self.sent_at.is_none_or(|t| t.elapsed() >= REPORT);
            if is_overlay && due && self.sent != Some(cursor) {
                emit_to(app, "overlay", "cursor", Point { x: point.0, y: point.1 });
                self.sent = Some(cursor);
                self.sent_at = Some(Instant::now());
            }
        }
    }
}

fn step_apps(app: &AppHandle, nook: &Nook, shown: &mut Vec<App>) {
    if nook.overlay.hwnd().is_none() || !nook.overlay.ready.load(Ordering::Acquire) {
        return shown.clear();
    }
    let list = apps::refresh(nook);
    if list != *shown {
        emit_to(app, "overlay", "apps", &list);
        *shown = list;
    }
}

/// The widgets take their colours from the Windows wallpaper while Nook's is off.
fn step_backdrop(app: &AppHandle, nook: &Nook, shown: &mut Option<Backdrop>) {
    if nook.store.settings().wallpaper {
        return *shown = None;
    }
    let now = backdrop::current(&nook.tools.roaming());
    if shown.as_ref() != Some(&now) {
        if matches!(now, Backdrop::Live) {
            warn("wallpaper", "another program shows a live one");
        }
        emit(app, "desk", ());
        *shown = Some(now);
    }
}

fn step_media(app: &AppHandle, nook: &Nook, reader: &mut Reader) {
    let Some(now) = reader.read().or_warn("media") else { return };
    let mut known = lock(&nook.media);
    if changed(known.as_ref(), now.as_ref()) {
        emit(app, "media", &now);
        *known = now;
    }
}
