//! Discord calls, recognised by Discord using a microphone.
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::AppHandle;
use windows::core::{Interface, Result};
use windows::Win32::Media::Audio::{
    eCapture, AudioSessionStateActive, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator,
    MMDeviceEnumerator, DEVICE_STATE_ACTIVE,
};
use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL};
use windows::Win32::UI::Input::KeyboardAndMouse::{VIRTUAL_KEY, VK_CONTROL, VK_D, VK_M, VK_SHIFT};
use windows::Win32::UI::WindowsAndMessaging::{ShowWindowAsync, SW_MINIMIZE};

use crate::commands::{run, Reply};
use crate::lock;
use crate::log::{warn, OrWarn};
use crate::native::apps::focus;
use crate::native::{input, process, window};
use crate::nook::{emit, Nook};

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Call {
    pub app: String,
    pub since: i64,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CallAction {
    Mute,
    Deafen,
}

/// Discord, Discord PTB and Discord Canary.
fn is_discord(path: &str) -> bool {
    let name = nook_core::apps::file_name(path).to_lowercase();
    matches!(name.as_str(), "discord.exe" | "discordptb.exe" | "discordcanary.exe")
}

fn is_recording() -> Result<bool> {
    // SAFETY: calls on interfaces obtained just before, in the process MTA.
    unsafe {
        let all: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let devices = all.EnumAudioEndpoints(eCapture, DEVICE_STATE_ACTIVE)?;
        for d in 0..devices.GetCount()? {
            let Ok(manager) = devices.Item(d).and_then(|d| d.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None))
            else {
                continue;
            };
            let sessions = manager.GetSessionEnumerator()?;
            for s in 0..sessions.GetCount()? {
                let Ok(session) = sessions.GetSession(s).and_then(|s| s.cast::<IAudioSessionControl2>()) else {
                    continue;
                };
                if session.GetState().is_ok_and(|s| s == AudioSessionStateActive)
                    && session.GetProcessId().ok().and_then(process::path).is_some_and(|p| is_discord(&p))
                {
                    return Ok(true);
                }
            }
        }
    }
    Ok(false)
}

pub fn step(app: &AppHandle, nook: &Nook) {
    let Some(on) = is_recording().or_warn("look for calls") else { return };
    let mut call = lock(&nook.tools.call);
    if on != call.is_some() {
        *call = on.then(|| Call { app: "Discord".into(), since: super::now_ms() });
        emit(app, "call", &*call);
    }
}

/// Focuses Discord, presses its shortcut and gives the focus back.
fn press(nook: &Nook, key: VIRTUAL_KEY) {
    let is_discord_window = |h: &isize| process::path(window::pid(*h)).is_some_and(|p| is_discord(&p));
    let Some(target) = window::apps().into_iter().find(is_discord_window) else {
        return warn("call", "Discord has no open window");
    };
    let before = nook.foreground();
    let was_minimised = window::is_minimised(target);
    focus(target);
    let deadline = Instant::now() + Duration::from_millis(700);
    while window::foreground() != target && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(10));
    }
    std::thread::sleep(Duration::from_millis(60));
    // Never type into anything but Discord.
    if window::foreground() == target && !input::modifier_down() {
        input::chord(&[VK_CONTROL, VK_SHIFT, key]);
        std::thread::sleep(Duration::from_millis(60));
    } else {
        warn("call", "Discord did not take the focus");
    }
    if was_minimised {
        // SAFETY: accepts any value.
        let _ = unsafe { ShowWindowAsync(window::handle(target), SW_MINIMIZE) };
    }
    if before != target && window::exists(before) {
        focus(before);
    }
}

#[tauri::command]
pub async fn call_get(app: AppHandle) -> Reply<Option<Call>> {
    run(app, |_, nook| lock(&nook.tools.call).clone()).await
}

#[tauri::command]
pub async fn call_action(app: AppHandle, action: CallAction) -> Reply<()> {
    run(app, move |_, nook| {
        press(
            nook,
            match action {
                CallAction::Mute => VK_M,
                CallAction::Deafen => VK_D,
            },
        );
    })
    .await
}
