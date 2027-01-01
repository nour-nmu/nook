//! Keeps the desktop as the settings say. Every step compares what should be with what is, so an Explorer restart, a
//! resolution change or a lost window all repair themselves.
use std::collections::HashMap;
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

use nook_core::cursor::Cursor;
use nook_core::fullscreen::{in_sight, Event, Role, Seen, Watch};
use nook_core::geom::{rect_to_css, PxRect, Rect};
use tauri::webview::{Color, PageLoadEvent};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::lock;
use crate::log::{warn, OrWarn};
use crate::native::desktop::Host;
use crate::native::{autostart, cursor, desktop, guard, surface, window};
use crate::nook::{emit_to, of, Nook, Surface};
use crate::tools::{search, turbo};

pub const STEP: Duration = Duration::from_millis(100);
const RETRY: Duration = Duration::from_secs(2);
const WARMTH_REFRESH: Duration = Duration::from_secs(10);

/// Every webview shares one browser process and so must use the same arguments. Occlusion detection would freeze the
/// wallpaper, because Windows considers a window behind the desktop icons covered. All pages are Nook's own, so they
/// share one renderer process instead of having one each and a spare, which saves most of the memory.
const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,\
     CalculateNativeWinOcclusion,SpareRendererForSitePerProcess \
     --process-per-site --renderer-process-limit=1";

/// Shown until the page has painted.
pub const DUSK: Color = Color(24, 22, 44, 255);

pub struct Keeper {
    started: Instant,
    retry_at: HashMap<&'static str, Instant>,
    fullscreen: Watch,
    /// What the page was told last, and which load of the page that was.
    windows: Option<(u32, Vec<Rect>)>,
    covered: ([u32; 2], bool),
    /// Whether the overlay lay over a full-screen app, and whether a call rang.
    over: (bool, bool),
    cursor: Option<(Cursor, u32)>,
    autostart: Option<bool>,
    turbo: Option<bool>,
    warmth_at: Option<Instant>,
}

impl Default for Keeper {
    fn default() -> Self {
        Keeper {
            started: Instant::now(),
            retry_at: HashMap::new(),
            fullscreen: Watch::default(),
            windows: None,
            covered: ([0; 2], false),
            over: (false, false),
            cursor: None,
            autostart: None,
            turbo: None,
            warmth_at: None,
        }
    }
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
        let chosen = want.cursor.map(|c| (c, dpi));
        if self.cursor != chosen {
            let media = nook.tools.media_dir();
            guard::set_cursor(chosen.as_ref().and_then(|(c, dpi)| cursor::load(&media, c, *dpi).or_warn("own cursor")));
            self.cursor = chosen;
        }

        let seen = window::seen();
        let now = self.started.elapsed().as_millis() as u64;
        match self.fullscreen.step(now, &monitor, foreground, &seen) {
            Some(Event::Hides(by)) => warn("hidden for full screen", window::describe(by)),
            Some(Event::Unsteady) => warn("full screen", "keeps changing, so the overlay stays for a minute"),
            None => {}
        }
        let fullscreen = self.fullscreen.active();

        // Nobody sees the wallpaper behind a game, so it stops drawing.
        let loads = [&nook.wallpaper, &nook.overlay].map(|s| s.loads.load(Ordering::Acquire));
        let covered = (loads, fullscreen);
        if self.covered != covered {
            emit_to(app, "wallpaper", "covered", fullscreen);
            emit_to(app, "overlay", "covered", fullscreen);
            self.covered = covered;
        }
        self.keep_wallpaper(app, nook, want.wallpaper, &monitor);

        let overlay = self.keep(app, &nook.overlay, want.overlay);
        let page_runs = overlay.is_some() && nook.overlay.ready.load(Ordering::Acquire);
        // Before it is shown again, so that the notch does not appear in an outdated shape.
        self.report_windows(app, nook, overlay.filter(|_| page_runs && !fullscreen), &seen, &monitor);
        if let Some(hwnd) = overlay {
            surface::fit(hwnd, &monitor);
            // Over a film or game the page draws nothing but the notch, or only somebody who calls.
            let rings = lock(&nook.tools.ring).is_some();
            surface::show(hwnd, !fullscreen || want.games || rings);
            let over = (fullscreen && want.games, rings);
            if self.over != over && (over.0 || over.1) {
                surface::keep_on_top(hwnd);
            }
            self.over = over;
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
        guard::hide_taskbar(want.replace_taskbar && page_runs);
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

    /// Tells the overlay where the user's windows are, maximised ones included. Layers that other programs draw over
    /// the whole screen are not windows to walk on or to make room for.
    fn report_windows(
        &mut self,
        app: &AppHandle,
        nook: &Nook,
        overlay: Option<isize>,
        seen: &[Seen],
        monitor: &PxRect,
    ) {
        let Some(overlay) = overlay else {
            self.windows = None;
            return;
        };
        let (origin, scale) = ((monitor.left, monitor.top), window::scale(overlay));
        let layer = |w: &Seen| w.role == Role::Helper && !w.maximised && w.rect.covers(monitor);
        let rects = in_sight(seen, monitor)
            .filter(|w| w.app && !w.hidden && !layer(w))
            .filter_map(|w| window::visible_rect(w.id))
            .filter(|r| r.intersects(monitor))
            .map(|r| rect_to_css(&r, origin, scale))
            .collect();
        let now = Some((nook.overlay.loads.load(Ordering::Acquire), rects));
        if now != self.windows {
            if let Some((_, rects)) = &now {
                emit_to(app, "overlay", "windows", rects);
            }
            self.windows = now;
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
