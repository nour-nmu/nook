//! Keeps the desktop as the settings say. Every step compares what should be with what is, so an Explorer restart, a
//! resolution change or a lost window all repair themselves.
use std::collections::HashMap;
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

use nook_core::geom::{rect_to_css, PxRect, Rect};
use tauri::webview::{Color, PageLoadEvent};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::lock;
use crate::log::{warn, OrWarn};
use crate::native::desktop::Host;
use crate::native::{autostart, desktop, guard, surface, window};
use crate::nook::{emit_to, of, Nook, Surface};
use crate::tools::{search, turbo};

pub const STEP: Duration = Duration::from_millis(100);
const RETRY: Duration = Duration::from_secs(2);
const WARMTH_REFRESH: Duration = Duration::from_secs(10);

/// Every webview shares one browser process and so must use the same arguments. Occlusion detection would freeze the
/// wallpaper, because Windows considers a window behind the desktop icons covered.
const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,CalculateNativeWinOcclusion";

/// Shown until the page has painted.
pub const DUSK: Color = Color(24, 22, 44, 255);

#[derive(Default)]
pub struct Keeper {
    retry_at: HashMap<&'static str, Instant>,
    windows: Vec<Rect>,
    overlay_known: bool,
    cursor: Option<([u8; 3], u32)>,
    autostart: Option<bool>,
    turbo: Option<bool>,
    warmth_at: Option<Instant>,
    covered: bool,
}

impl Keeper {
    pub fn step(&mut self, app: &AppHandle, nook: &Nook) {
        let want = nook.store.settings();
        let foreground = window::foreground();
        let ours = nook.is_surface(foreground);
        if foreground != 0 && !ours {
            nook.foreground.store(foreground, Ordering::Relaxed);
        }

        if self.autostart != Some(want.autostart) && !nook.store.is_first_run() {
            autostart::set(want.autostart);
            self.autostart = Some(want.autostart);
        }

        if self.turbo != Some(want.turbo) {
            turbo::set(&nook.tools.data_dir, want.turbo);
            self.turbo = Some(want.turbo);
        }
        if self.warmth_at.is_none_or(|t| t.elapsed() > WARMTH_REFRESH) {
            guard::set_warmth(*lock(&nook.tools.panel.warmth));
            self.warmth_at = Some(Instant::now());
        }

        self.keep(app, &nook.search, want.search && !nook.store.is_first_run());
        search::hide_on_blur(nook, foreground);

        let Some((monitor, dpi)) = window::primary_monitor() else { return };
        let cursor = want.cursor.map(|rgb| (rgb, dpi));
        if self.cursor != cursor {
            guard::set_cursor(want.cursor, dpi);
            self.cursor = cursor;
        }

        let apps = window::apps();
        let fullscreen = window::fullscreen_on(&monitor, foreground, &apps);

        if self.covered != fullscreen {
            // Nobody sees the wallpaper behind a game, so it stops drawing.
            emit_to(app, "wallpaper", "covered", fullscreen);
            self.covered = fullscreen;
        }
        self.keep_wallpaper(app, nook, want.wallpaper, &monitor);

        let overlay = self.keep(app, &nook.overlay, want.overlay);
        if let Some(hwnd) = overlay {
            surface::fit(hwnd, &monitor);
            surface::show(hwnd, !fullscreen);
        }

        if let Some(hwnd) = self.keep(app, &nook.desktop, want.desktop) {
            surface::fit(hwnd, &monitor);
            surface::show(hwnd, true);
            if surface::follow_show_desktop(hwnd, foreground, ours) {
                if let Some(overlay) = overlay {
                    surface::keep_on_top(overlay);
                }
            }
        }

        // The taskbar only goes once the page that replaces it is running.
        let page_runs = overlay.is_some() && nook.overlay.ready.load(Ordering::Acquire);
        guard::hide_taskbar(want.replace_taskbar && page_runs);

        self.report_windows(app, overlay.filter(|_| page_runs && !fullscreen), &apps, &monitor);
    }

    fn keep_wallpaper(&mut self, app: &AppHandle, nook: &Nook, want: bool, monitor: &PxRect) {
        // The lock is never held across window calls: they wait for the main thread, which takes it on quit.
        let known = *lock(&nook.wallpaper_host);
        let host = match self.keep(app, &nook.wallpaper, want) {
            Some(hwnd) => self.place_wallpaper(hwnd, known, monitor),
            None => {
                if let Some(old) = known {
                    desktop::repaint(&old);
                }
                None
            }
        };
        *lock(&nook.wallpaper_host) = host;
    }

    /// Without a place behind the icons the window stays hidden rather than cover the desktop.
    fn place_wallpaper(&mut self, hwnd: isize, known: Option<Host>, monitor: &PxRect) -> Option<Host> {
        let mut host = known.filter(|h| desktop::is_attached(hwnd, h));
        if host.is_none() {
            surface::show(hwnd, false);
            if !self.due("attach") {
                return None;
            }
            host = desktop::attach(hwnd, monitor);
            if host.is_none() {
                warn("wallpaper", "no layer behind the desktop icons");
            }
        }
        let host = host?;
        desktop::arrange(hwnd, &host, monitor);
        surface::show(hwnd, true);
        Some(host)
    }

    /// True at most once per retry interval for each thing that can fail.
    fn due(&mut self, what: &'static str) -> bool {
        let now = Instant::now();
        let due = self.retry_at.get(what).is_none_or(|at| now >= *at);
        if due {
            self.retry_at.insert(what, now + RETRY);
        }
        due
    }

    /// Creates or destroys the window as wanted. Returns it once it exists.
    fn keep(&mut self, app: &AppHandle, surface: &Surface, want: bool) -> Option<isize> {
        let known = surface.raw_hwnd();
        if want && window::exists(known) {
            return Some(known);
        }
        if known != 0 {
            surface.set_hwnd(0);
            self.retry_at.remove(surface.label);
        }
        if let Some(old) = app.get_webview_window(surface.label) {
            // Its label becomes free a moment later, so a wanted window is rebuilt on a later step.
            if self.due(surface.label) {
                old.destroy().or_warn("close surface");
            }
            return None;
        }
        if !want || !self.due(surface.label) {
            return None;
        }
        let hwnd = create(app, surface.label).or_warn("create surface")?;
        surface.set_hwnd(hwnd);
        Some(hwnd)
    }

    fn report_windows(&mut self, app: &AppHandle, overlay: Option<isize>, apps: &[isize], monitor: &PxRect) {
        let Some(overlay) = overlay else {
            self.overlay_known = false;
            return;
        };
        let (origin, scale) = ((monitor.left, monitor.top), window::scale(overlay));
        let now: Vec<Rect> = apps
            .iter()
            .filter(|h| !window::is_minimised(**h))
            .filter_map(|h| window::visible_rect(*h))
            .filter(|r| r.intersects(monitor))
            .map(|r| rect_to_css(&r, origin, scale))
            .collect();
        if !self.overlay_known || now != self.windows {
            emit_to(app, "overlay", "windows", &now);
            self.windows = now;
            self.overlay_known = true;
        }
    }
}

fn create(app: &AppHandle, label: &'static str) -> tauri::Result<isize> {
    let mut window = builder(app, label);
    if label == "wallpaper" {
        window = window.background_color(DUSK);
    }
    if label != "overlay" {
        // Files dropped on the overlay go to the shelf.
        window = window.disable_drag_drop_handler();
    }
    let window = window
        .decorations(false)
        .resizable(false)
        .shadow(false)
        .transparent(label != "wallpaper")
        .focused(false)
        .focusable(matches!(label, "desktop" | "search"))
        .skip_taskbar(true)
        .on_page_load(|window: WebviewWindow, load| {
            // A reloaded page has to prove again that it runs.
            if load.event() == PageLoadEvent::Started && window.label() == "overlay" {
                of(window.app_handle()).overlay.ready.store(false, Ordering::Release);
            }
        })
        .build()?;
    let hwnd = window.hwnd()?.0 as isize;
    match label {
        // Styled when it is attached.
        "wallpaper" => {}
        "desktop" => {
            surface::configure(hwnd, true, true);
            app.run_on_main_thread(move || surface::pin_to_bottom(hwnd))?;
        }
        "search" => {
            surface::configure(hwnd, true, false);
            surface::keep_on_top(hwnd);
        }
        _ => {
            surface::configure(hwnd, false, true);
            surface::keep_on_top(hwnd);
        }
    }
    Ok(hwnd)
}

/// What all windows have in common. They start hidden.
pub fn builder<'a>(app: &'a AppHandle, label: &str) -> WebviewWindowBuilder<'a, tauri::Wry, AppHandle> {
    WebviewWindowBuilder::new(app, label, WebviewUrl::App("index.html".into()))
        .title("Nook")
        .visible(false)
        .additional_browser_args(BROWSER_ARGS)
        // A link dropped on the page must not replace Nook with a website.
        .on_navigation(|url| matches!(url.host_str(), None | Some("tauri.localhost" | "localhost")))
}
