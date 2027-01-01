//! Start with Windows, through the current user's Run key. The installer removes the same value on uninstall.
use windows::core::{w, HSTRING, PCWSTR};
use windows::Win32::Foundation::ERROR_FILE_NOT_FOUND;
use windows::Win32::System::Registry::{RegDeleteKeyValueW, RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ};

use crate::log::{warn, OrWarn};

const KEY: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
const NAME: PCWSTR = w!("Nook");

/// Tells a start with Windows from one by the user.
pub const FLAG: &str = "--autostart";

pub fn set(on: bool) {
    if !on {
        // SAFETY: static strings.
        let result = unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, KEY, NAME) };
        if result != ERROR_FILE_NOT_FOUND {
            result.ok().or_warn("disable autostart");
        }
        return;
    }
    let Some(exe) = std::env::current_exe().or_warn("enable autostart") else { return };
    let Some(exe) = exe.to_str() else { return warn("enable autostart", "unusual install path") };
    let command = HSTRING::from(format!("\"{exe}\" {FLAG}"));
    let bytes = (command.len() + 1) * 2;
    // SAFETY: an HSTRING is NUL terminated, so `bytes` including the terminator are readable.
    unsafe { RegSetKeyValueW(HKEY_CURRENT_USER, KEY, NAME, REG_SZ.0, Some(command.as_ptr().cast()), bytes as u32) }
        .ok()
        .or_warn("enable autostart");
}
