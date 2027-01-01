//! The commands of docs/ARCHITECTURE.md. OS calls run on the blocking pool, never on the main thread.
use std::sync::atomic::Ordering;

use nook_core::apps::App;
use nook_core::audio::{AudioSession, Devices, MASTER, SYSTEM};
use nook_core::geom::Rect;
use nook_core::media::{Media, MediaAction};
use nook_core::net::Weather;
use nook_core::state::State;
use nook_core::stats::Stats;
use tauri::ipc::Response;
use tauri::{AppHandle, WebviewWindow};
use windows::Win32::UI::Input::KeyboardAndMouse::VK_LWIN;

use crate::log::{warn, OrWarn};
use crate::native::{apps, audio, backdrop, input, media, system};
use crate::nook::{self, emit, emit_to, Nook};
use crate::{lock, net};

pub type Reply<T> = Result<T, String>;

/// Runs `f` off the main thread. Only a panic makes the command fail; ordinary failures are logged where they happen.
pub async fn run<T: Send + 'static>(
    app: AppHandle,
    f: impl FnOnce(&AppHandle, &Nook) -> T + Send + 'static,
) -> Reply<T> {
    let job = move || f(&app, &nook::of(&app));
    tauri::async_runtime::spawn_blocking(job).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn state_get(app: AppHandle, window: WebviewWindow) -> Reply<Option<State>> {
    // The first thing a page asks for, right after it started to listen for events.
    if let Some(surface) = nook::of(&app).surface(window.label()) {
        surface.loads.fetch_add(1, Ordering::AcqRel);
    }
    run(app, |_, nook| nook.store.get()).await
}

#[tauri::command]
pub async fn state_patch(app: AppHandle, patch: State) -> Reply<()> {
    run(app, |app, nook| nook.store.patch(patch, |state| emit(app, "state", state))).await
}

#[tauri::command]
pub async fn media_get(app: AppHandle) -> Reply<Option<Media>> {
    run(app, |_, nook| lock(&nook.media).clone()).await
}

#[tauri::command]
pub async fn media_control(app: AppHandle, action: MediaAction, position_ms: Option<f64>) -> Reply<()> {
    run(app, move |_, _| {
        media::control(action, position_ms.map(|p| p as i64)).or_warn("media control");
    })
    .await
}

#[tauri::command]
pub async fn audio_get(app: AppHandle) -> Reply<Vec<AudioSession>> {
    run(app, |_, nook| {
        let Some(mix) = audio::read().or_warn("read volumes") else { return Vec::new() };
        let master =
            AudioSession { id: MASTER.into(), name: "Volume".into(), icon: None, volume: mix.volume, muted: mix.muted };
        let sessions = mix.groups.into_iter().map(|g| {
            let (name, icon) = if g.id == SYSTEM { ("System sounds".into(), None) } else { nook.looks.get(&g.path) };
            AudioSession { id: g.id, name, icon, volume: g.volume, muted: g.muted }
        });
        std::iter::once(master).chain(sessions).collect()
    })
    .await
}

#[tauri::command]
pub async fn audio_set(app: AppHandle, id: String, volume: f32, muted: bool) -> Reply<()> {
    run(app, move |_, _| {
        audio::set(&id, volume, muted).or_warn("set volume");
    })
    .await
}

#[tauri::command]
pub async fn devices_get(app: AppHandle) -> Reply<Devices> {
    run(app, |_, _| audio::devices().or_warn("list sound devices").unwrap_or_default()).await
}

#[tauri::command]
pub async fn device_use(app: AppHandle, id: String) -> Reply<()> {
    run(app, move |_, _| {
        audio::use_device(&id).map_err(|e| {
            warn("choose sound device", e);
            "Windows did not switch to it".to_owned()
        })
    })
    .await?
}

#[tauri::command]
pub async fn apps_get(app: AppHandle) -> Reply<Vec<App>> {
    run(app, |_, nook| {
        nook.looks.retry_missing_icons();
        apps::refresh(nook)
    })
    .await
}

#[tauri::command]
pub async fn app_activate(app: AppHandle, path: String) -> Reply<()> {
    run(app, move |_, nook| {
        let pinned = nook.store.settings().pinned;
        lock(&nook.apps).activate(&path, &pinned, nook.foreground());
    })
    .await
}

#[tauri::command(async)]
pub fn set_hit_rects(app: AppHandle, window: WebviewWindow, rects: Vec<Rect>) {
    let nook = nook::of(&app);
    let surface = [&nook.desktop, &nook.overlay].into_iter().find(|s| s.label == window.label());
    if let Some(surface) = surface {
        *lock(&surface.rects) = rects;
        surface.ready.store(true, Ordering::Release);
    }
}

#[tauri::command(async)]
pub fn open_start() {
    input::chord(&[VK_LWIN]);
}

#[tauri::command(async)]
pub fn show_main(app: AppHandle, tab: String) {
    crate::open_main(&app);
    emit_to(&app, "main", "tab", tab);
}

#[tauri::command]
pub async fn lyrics_get(app: AppHandle, artist: String, title: String, duration_ms: f64) -> Reply<Option<String>> {
    run(app, move |_, _| net::lyrics(&artist, &title, duration_ms as i64)).await
}

#[tauri::command]
pub async fn weather_get(app: AppHandle, city: String) -> Reply<Option<Weather>> {
    run(app, move |_, _| net::weather(&city)).await
}

#[tauri::command]
pub async fn stats_get(app: AppHandle) -> Reply<Stats> {
    run(app, |_, nook| system::stats(&mut lock(&nook.tools.cpu)).map_err(|e| e.to_string())).await?
}

/// The picture Windows itself shows behind the icons, as the bytes of an image file. Empty for a live wallpaper.
#[tauri::command]
pub async fn desk_get(app: AppHandle) -> Reply<Response> {
    run(app, |_, nook| backdrop::current(&nook.tools.roaming()).bytes().map(Response::new)).await?
}

#[tauri::command(async)]
pub fn quit(app: AppHandle) {
    app.exit(0);
}
