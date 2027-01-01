//! Calls in Discord and WhatsApp: who rings, which voice channel one is in, and the apps' own buttons.
//!
//! Neither app has an interface for this, so Nook reads and presses the buttons in their windows. It looks only while
//! there is a reason to: the app makes a sound, uses the microphone, or shows a notification.
use std::time::{Duration, Instant};

use nook_core::apps::file_name;
use nook_core::calls::{app_named, app_of, button, channel, ring, Button as Meaning, Ring, Voice};
use serde::{Deserialize, Serialize};
use tauri::AppHandle;
use windows::core::Result;
use windows::Win32::UI::Input::KeyboardAndMouse::{VIRTUAL_KEY, VK_CONTROL, VK_D, VK_M, VK_SHIFT};
use windows::Win32::UI::WindowsAndMessaging::{ShowWindowAsync, SW_MINIMIZE};

use crate::commands::{run, Reply};
use crate::lock;
use crate::log::{warn, OrWarn};
use crate::native::apps::focus;
use crate::native::audio::{self, Use};
use crate::native::uia::{Button, Reader};
use crate::native::{input, process, window};
use crate::nook::{emit, Nook};

const DISCORD: &str = "Discord";
/// How often a call that goes on is read again.
const VOICE_EVERY: Duration = Duration::from_secs(3);
const NOTIFICATION: &str = "Windows.UI.Core.CoreWindow";
/// Without any sound device there is nothing to go by but the clock.
const DEAF_EVERY: Duration = Duration::from_secs(4);

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Call {
    pub app: &'static str,
    pub since: i64,
    #[serde(flatten)]
    pub voice: Voice,
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CallAction {
    Mute,
    Deafen,
    Leave,
    Accept,
    Decline,
}

/// A window in which one of the apps may show its buttons.
struct Place {
    hwnd: isize,
    /// None for a notification, whose text names the app.
    app: Option<&'static str>,
}

/// Notifications always, windows only when one of the apps has given a reason to look.
fn places(windows_too: bool) -> Vec<Place> {
    let place = |hwnd: isize| {
        let (class, visible) = (window::class(hwnd), window::is_visible(hwnd));
        if !windows_too && (!visible || class != NOTIFICATION) {
            return None;
        }
        // Discord keeps its window when it is closed to the tray.
        if !visible && !class.starts_with("Chrome_WidgetWin") {
            return None;
        }
        let path = process::path(window::pid(hwnd))?;
        let program = file_name(&path);
        if class == NOTIFICATION && program.eq_ignore_ascii_case("ShellExperienceHost.exe") {
            return Some(Place { hwnd, app: None });
        }
        let title = window::title(hwnd);
        let app = app_of(program, &title).filter(|_| !title.is_empty())?;
        Some(Place { hwnd, app: Some(app) })
    };
    window::all().into_iter().filter_map(place).collect()
}

fn find(buttons: &[Button], wanted: Meaning) -> Option<&Button> {
    buttons.iter().find(|b| button(&b.name).is_some_and(|(meaning, _)| meaning == wanted))
}

/// The call that rings in this window, if its two buttons are there.
fn ringing(reader: &Reader, place: &Place) -> Result<Option<(Ring, Vec<Button>)>> {
    let root = reader.window(place.hwnd)?;
    let Some(app) = place.app.or_else(|| reader.texts(&root).ok()?.iter().find_map(|t| app_named(t))) else {
        return Ok(None);
    };
    let buttons = reader.buttons(&root)?;
    let (Some(accept), Some(_)) = (find(&buttons, Meaning::Accept), find(&buttons, Meaning::Decline)) else {
        return Ok(None);
    };
    let both = |labels: &[String]| labels.iter().any(|l| button(l).is_some_and(|(m, _)| m == Meaning::Decline));
    // Buttons that are not side by side do not belong to one call.
    let labels = reader.labels_around(accept, 5, both)?;
    Ok((!labels.is_empty()).then(|| (ring(app, &labels), buttons)))
}

/// What Discord shows about the voice channel. None while it is in none.
fn voice(reader: &Reader, place: &Place) -> Result<Option<Voice>> {
    let buttons = reader.buttons(&reader.window(place.hwnd)?)?;
    let Some(leave) = find(&buttons, Meaning::Leave) else { return Ok(None) };
    let labels = reader.labels_around(leave, 4, |l| channel(l).is_some())?;
    let state = |wanted| {
        let found = find(&buttons, wanted)?;
        Some(found.on.unwrap_or(false) || button(&found.name)?.1)
    };
    Ok(Some(Voice { channel: channel(&labels), muted: state(Meaning::Mute), deafened: state(Meaning::Deafen) }))
}

/// One window that fails must not hide the others, so failures are logged and skipped.
fn first<T>(places: &[Place], mut look: impl FnMut(&Place) -> Result<Option<T>>) -> Option<T> {
    places.iter().find_map(|p| look(p).or_warn("read call window").flatten())
}

#[derive(Default)]
pub struct Watcher {
    reader: Option<Reader>,
    voice: Option<Voice>,
    voice_at: Option<Instant>,
    deaf_at: Option<Instant>,
    /// Looks in a row that did not find the ringing call any more.
    missed: u8,
}

// SAFETY: UI Automation objects made in the MTA may be used from any of its threads.
unsafe impl Send for Watcher {}

impl Watcher {
    pub fn step(&mut self, app: &AppHandle, nook: &Nook) {
        if !nook.store.settings().calls {
            *self = Watcher::default();
            set_ring(app, nook, None);
            return set_call(app, nook, None);
        }
        let heard = audio::uses(|path| {
            let name = file_name(path);
            // The WhatsApp app plays its sounds through a web view.
            app_named(name).or_else(|| name.eq_ignore_ascii_case("msedgewebview2.exe").then_some("WhatsApp"))
        });
        let Some(heard) = heard.or_warn("listen for calls") else { return };
        let deaf = heard.devices == 0 && self.deaf_at.is_none_or(|t| t.elapsed() > DEAF_EVERY);
        if deaf {
            self.deaf_at = Some(Instant::now());
        }
        let busy = lock(&nook.tools.ring).is_some();
        let sounds = |app: &str| deaf || busy || heard.list.iter().any(|(a, _)| *a == app);
        let windows_too = deaf || busy || !heard.list.is_empty();
        let places: Vec<Place> = places(windows_too).into_iter().filter(|p| p.app.is_none_or(sounds)).collect();
        let talking = heard.list.contains(&(DISCORD, Use::Microphone));
        if places.is_empty() && !talking {
            set_ring(app, nook, None);
            if heard.devices > 0 {
                self.voice = None;
                set_call(app, nook, None);
            }
            return;
        }
        if self.reader.is_none() {
            self.reader = Reader::new().or_warn("read other windows");
        }
        let Some(reader) = &self.reader else { return };

        match first(&places, |p| ringing(reader, p)) {
            Some((ring, _)) => {
                self.missed = 0;
                set_ring(app, nook, Some(ring));
            }
            None if self.missed > 0 || !busy => set_ring(app, nook, None),
            None => self.missed += 1,
        }

        let known = lock(&nook.tools.call).is_some();
        if (talking || known || deaf) && self.voice_at.is_none_or(|t| t.elapsed() > VOICE_EVERY) {
            self.voice_at = Some(Instant::now());
            let discord: Vec<Place> = places.into_iter().filter(|p| p.app == Some(DISCORD)).collect();
            self.voice = first(&discord, |p| voice(reader, p));
        }
        // Discord lets go of the microphone while one is muted, but still shows the channel.
        let on = talking || self.voice.is_some();
        let since = lock(&nook.tools.call).as_ref().map_or_else(super::now_ms, |c| c.since);
        set_call(app, nook, on.then(|| Call { app: DISCORD, since, voice: self.voice.clone().unwrap_or_default() }));
    }
}

fn set_call(app: &AppHandle, nook: &Nook, now: Option<Call>) {
    let mut call = lock(&nook.tools.call);
    if *call != now {
        *call = now;
        emit(app, "call", &*call);
    }
}

fn set_ring(app: &AppHandle, nook: &Nook, now: Option<Ring>) {
    let mut ring = lock(&nook.tools.ring);
    if *ring != now {
        *ring = now;
        emit(app, "ring", &*ring);
    }
}

/// Presses the app's own button. False if it is not there.
fn press_button(wanted: Meaning) -> Result<bool> {
    let reader = Reader::new()?;
    let places = places(true);
    let buttons = if matches!(wanted, Meaning::Accept | Meaning::Decline) {
        first(&places, |p| ringing(&reader, p)).map(|(_, buttons)| buttons)
    } else {
        first(&places, |p| {
            let buttons = match p.app {
                Some(DISCORD) => reader.buttons(&reader.window(p.hwnd)?)?,
                _ => return Ok(None),
            };
            Ok(find(&buttons, Meaning::Leave).is_some().then_some(buttons))
        })
    };
    match buttons.as_deref().and_then(|b| find(b, wanted)) {
        Some(found) => found.press().map(|()| true),
        None => Ok(false),
    }
}

/// Focuses Discord, presses its shortcut and gives the focus back.
fn press_keys(nook: &Nook, key: VIRTUAL_KEY) -> bool {
    let is_discord =
        |h: &isize| process::path(window::pid(*h)).is_some_and(|p| app_named(file_name(&p)) == Some(DISCORD));
    let Some(target) = window::apps().into_iter().find(is_discord) else { return false };
    let before = nook.foreground();
    let was_minimised = window::is_minimised(target);
    focus(target);
    let deadline = Instant::now() + Duration::from_millis(700);
    while window::foreground() != target && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(10));
    }
    std::thread::sleep(Duration::from_millis(60));
    // Never type into anything but Discord.
    let ready = window::foreground() == target && !input::modifier_down();
    if ready {
        input::chord(&[VK_CONTROL, VK_SHIFT, key]);
        std::thread::sleep(Duration::from_millis(60));
    }
    if was_minimised {
        // SAFETY: accepts any value.
        let _ = unsafe { ShowWindowAsync(window::handle(target), SW_MINIMIZE) };
    }
    if before != target && window::exists(before) {
        focus(before);
    }
    ready
}

#[tauri::command]
pub async fn call_get(app: AppHandle) -> Reply<Option<Call>> {
    run(app, |_, nook| lock(&nook.tools.call).clone()).await
}

#[tauri::command]
pub async fn ring_get(app: AppHandle) -> Reply<Option<Ring>> {
    run(app, |_, nook| lock(&nook.tools.ring).clone()).await
}

/// Fails with a sentence for the user when the app did not take it.
#[tauri::command]
pub async fn call_action(app: AppHandle, action: CallAction) -> Reply<()> {
    run(app, move |app, nook| {
        let (wanted, key) = match action {
            CallAction::Mute => (Meaning::Mute, Some(VK_M)),
            CallAction::Deafen => (Meaning::Deafen, Some(VK_D)),
            CallAction::Leave => (Meaning::Leave, None),
            CallAction::Accept => (Meaning::Accept, None),
            CallAction::Decline => (Meaning::Decline, None),
        };
        let done = press_button(wanted).or_warn("press call button").unwrap_or(false)
            || key.is_some_and(|key| press_keys(nook, key));
        if !done {
            warn("call", format!("no button for {action:?}"));
            return Err("The app did not show that button. Please use its own window.".to_owned());
        }
        if matches!(action, CallAction::Accept | CallAction::Decline) {
            set_ring(app, nook, None);
        }
        Ok(())
    })
    .await?
}
