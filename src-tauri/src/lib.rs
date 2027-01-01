//! Nook for Windows: the operating system side. See docs/ARCHITECTURE.md.
#![cfg(windows)]

mod commands;
mod end_of_session;
mod keeper;
mod log;
mod native;
mod net;
mod nook;
mod store;
mod tools;
mod watch;

use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{App, AppHandle, DragDropEvent, Manager, RunEvent, WindowEvent};

use crate::log::OrWarn;
use crate::native::{autostart, com, desktop, guard, surface};
use crate::nook::Nook;
use crate::store::Store;
use crate::tools::{
    call, cleaner, clipboard, disks, docs, download, own, panel, power, programs, search, turbo, update, Tools,
};

/// A poisoned lock only means another thread panicked; the data is still the best we have.
pub(crate) fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The installer passes this so that Nook undoes its changes before it is replaced or removed.
const QUIT: &str = "--quit";

pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            if args.iter().any(|a| a == QUIT) {
                app.exit(0);
            } else if !args.iter().any(|a| a == autostart::FLAG) {
                open_main(app);
            }
        }))
        .setup(|app| setup(app).map_err(Into::into))
        .invoke_handler(tauri::generate_handler![
            commands::state_get,
            commands::state_patch,
            commands::media_get,
            commands::media_control,
            commands::audio_get,
            commands::audio_set,
            commands::devices_get,
            commands::device_use,
            commands::apps_get,
            commands::app_activate,
            commands::set_hit_rects,
            commands::open_start,
            commands::show_main,
            commands::lyrics_get,
            commands::weather_get,
            commands::stats_get,
            commands::desk_get,
            commands::quit,
            docs::doc_get,
            docs::doc_put,
            own::media_save,
            own::media_delete,
            own::media_dir,
            clipboard::clips_get,
            clipboard::clip_use,
            clipboard::clips_clear,
            search::search,
            search::file_info,
            search::open_path,
            search::reveal_path,
            search::hide_search,
            download::download_ready,
            download::download_start,
            download::downloads_get,
            panel::panel_get,
            panel::panel_set,
            power::open_settings,
            power::power,
            power::record_toggle,
            call::call_get,
            call::ring_get,
            call::call_action,
            cleaner::junk_scan,
            cleaner::junk_clean,
            disks::drives_get,
            disks::usage_scan,
            programs::installed_get,
            programs::uninstall,
            update::update_get,
            update::update_check,
            update::update_install,
        ])
        .build(tauri::generate_context!());
    match app {
        Ok(app) => app.run(on_event),
        Err(e) => log::warn("start", e),
    }
}

fn setup(app: &mut App) -> tauri::Result<()> {
    let dir = app.path().app_data_dir()?;
    std::fs::create_dir_all(&dir)?;
    log::init(&dir.join("nook.log"));
    guard::init(dir.join("restore-desktop"));
    com::init();
    turbo::restore(&dir);
    let store = Store::open(dir.join("state.json"));
    let first_run = store.is_first_run();
    if std::env::args().any(|a| a == QUIT) {
        // Nook was not running, and by now everything it could have left behind is repaired. An uninstall during an
        // update removed the autostart entry, so it is written again.
        if !first_run {
            autostart::set(store.settings().autostart);
        }
        std::process::exit(0);
    }

    let tools = Tools::new(dir);
    own::prepare(&tools.media_dir());
    let nook = Arc::new(Nook::new(store, tools));
    app.manage(nook);

    let (width, height) = main_size(app);
    let main = keeper::builder(app.handle(), "main")
        .decorations(false)
        .inner_size(width, height)
        .min_inner_size(820.0, 560.0)
        .center()
        .background_color(keeper::DUSK)
        .disable_drag_drop_handler()
        .build()?;
    add_tray(app)?;
    end_of_session::watch(main.hwnd()?.0 as isize, app.handle());
    watch::start(app.handle());
    tools::start(app.handle());
    let started_with = |flag: &str| std::env::args().any(|a| a == flag);
    if (first_run && !started_with(autostart::FLAG)) || started_with(update::UPDATED_OPEN) {
        open_main(app.handle());
    }
    Ok(())
}

/// The app's usual size, or less where the space beside the taskbar is smaller.
fn main_size(app: &App) -> (f64, f64) {
    const USUAL: (f64, f64) = (1080.0, 700.0);
    const MARGIN: f64 = 32.0;
    let Some(monitor) = app.primary_monitor().ok().flatten() else { return USUAL };
    let free = monitor.work_area().size.to_logical::<f64>(monitor.scale_factor());
    (USUAL.0.min(free.width - MARGIN), USUAL.1.min(free.height - MARGIN))
}

fn add_tray(app: &App) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open Nook", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let mut tray = TrayIconBuilder::new()
        .tooltip("Nook")
        .menu(&Menu::with_items(app, &[&open, &quit])?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => open_main(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                open_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app).map(|_| ())
}

pub(crate) fn open_main(app: &AppHandle) {
    let Some(main) = app.get_webview_window("main") else { return };
    main.unminimize().and_then(|()| main.show()).and_then(|()| main.set_focus()).or_warn("open Nook");
}

/// Saves the state and undoes every change to the PC. Safe to call twice.
pub(crate) fn put_everything_back(nook: &Nook) {
    nook.closing.store(true, Ordering::Release);
    guard::close();
    turbo::restore(&nook.tools.data_dir);
    nook.store.flush();
}

fn on_event(app: &AppHandle, event: RunEvent) {
    match event {
        // Windows live until Nook quits: closing the app hides it, and Alt+F4 on a widget does nothing.
        RunEvent::WindowEvent { label, event: WindowEvent::CloseRequested { api, .. }, .. } => {
            api.prevent_close();
            if label == "main" {
                if let Some(main) = app.get_webview_window(&label) {
                    main.hide().or_warn("hide Nook");
                }
            }
        }
        RunEvent::WindowEvent { label, event: WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }), .. }
            if label == "overlay" =>
        {
            let paths: Vec<_> = paths.iter().map(|p| p.to_string_lossy().into_owned()).collect();
            nook::emit(app, "shelf-drop", paths);
        }
        // Losing the last window is not a reason to quit. `exit(0)` carries a code.
        RunEvent::ExitRequested { code: None, api, .. } => api.prevent_exit(),
        RunEvent::Exit => {
            let nook = nook::of(app);
            put_everything_back(&nook);
            let host = *lock(&nook.wallpaper_host);
            if let (Some(hwnd), Some(host)) = (nook.wallpaper.hwnd(), host) {
                surface::show(hwnd, false);
                desktop::repaint(&host);
            }
        }
        _ => {}
    }
}
