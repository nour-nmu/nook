//! Lock, sleep, restart, shut down; settings pages; and the Game Bar recorder.
use serde::Deserialize;
use tauri::AppHandle;
use windows::core::{Owned, Result};
use windows::Win32::Foundation::{HANDLE, LUID};
use windows::Win32::Security::{
    AdjustTokenPrivileges, LookupPrivilegeValueW, LUID_AND_ATTRIBUTES, SE_PRIVILEGE_ENABLED, SE_SHUTDOWN_NAME,
    TOKEN_ADJUST_PRIVILEGES, TOKEN_PRIVILEGES, TOKEN_QUERY,
};
use windows::Win32::System::Power::SetSuspendState;
use windows::Win32::System::Shutdown::{
    ExitWindowsEx, LockWorkStation, EWX_POWEROFF, EWX_REBOOT, EXIT_WINDOWS_FLAGS, SHTDN_REASON_FLAG_PLANNED,
    SHTDN_REASON_MAJOR_OTHER,
};
use windows::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};
use windows::Win32::UI::Input::KeyboardAndMouse::{VK_LWIN, VK_MENU, VK_R};

use crate::commands::{run, Reply};
use crate::log::OrWarn;
use crate::native::apps::shell_open;
use crate::native::{com, input};

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PowerAction {
    Lock,
    Sleep,
    Restart,
    Shutdown,
}

/// Without a force flag, so a program with unsaved work can still stop it.
fn end_session(how: EXIT_WINDOWS_FLAGS) -> Result<()> {
    // SAFETY: standard privilege dance on our own token; every out pointer outlives its call.
    unsafe {
        let mut token = HANDLE::default();
        OpenProcessToken(GetCurrentProcess(), TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY, &mut token)?;
        let token = Owned::new(token);
        let mut id = LUID::default();
        LookupPrivilegeValueW(None, SE_SHUTDOWN_NAME, &mut id)?;
        let privileges = TOKEN_PRIVILEGES {
            PrivilegeCount: 1,
            Privileges: [LUID_AND_ATTRIBUTES { Luid: id, Attributes: SE_PRIVILEGE_ENABLED }],
        };
        AdjustTokenPrivileges(*token, false, Some(&privileges), 0, None, None)?;
        ExitWindowsEx(how, SHTDN_REASON_MAJOR_OTHER | SHTDN_REASON_FLAG_PLANNED)
    }
}

#[tauri::command]
pub async fn power(app: AppHandle, action: PowerAction) -> Reply<()> {
    run(app, move |_, nook| {
        nook.store.flush();
        match action {
            // SAFETY: no preconditions.
            PowerAction::Lock => unsafe { LockWorkStation() },
            PowerAction::Sleep => {
                // SAFETY: no preconditions. Sleep rather than hibernate, with wake timers left alone.
                let ok = unsafe { SetSuspendState(false, false, false) };
                if ok {
                    Ok(())
                } else {
                    Err(windows::core::Error::from_thread())
                }
            }
            PowerAction::Restart => end_session(EWX_REBOOT),
            PowerAction::Shutdown => end_session(EWX_POWEROFF),
        }
        .or_warn("power");
    })
    .await
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SettingsPage {
    Network,
    Bluetooth,
    Notifications,
    Display,
    Sound,
}

#[tauri::command]
pub async fn open_settings(app: AppHandle, page: SettingsPage) -> Reply<()> {
    run(app, move |_, _| {
        let uri = match page {
            SettingsPage::Network => "ms-settings:network",
            SettingsPage::Bluetooth => "ms-settings:bluetooth",
            SettingsPage::Notifications => "ms-settings:notifications",
            SettingsPage::Display => "ms-settings:display",
            SettingsPage::Sound => "ms-settings:sound",
        };
        com::sta(|| shell_open(uri, None)).or_warn("open settings");
    })
    .await
}

/// Win+Alt+R belongs to the Xbox Game Bar. Without it, nothing happens.
#[tauri::command(async)]
pub fn record_toggle() {
    input::chord(&[VK_LWIN, VK_MENU, VK_R]);
}
