//! Hiding and showing every taskbar. Only `guard` calls this, so that it is always undone.
use windows::core::w;
use windows::Win32::UI::WindowsAndMessaging::{FindWindowExW, ShowWindowAsync, SW_HIDE, SW_SHOWNA};

use super::window::{handle, is_visible};

fn taskbars() -> Vec<isize> {
    let mut found = Vec::new();
    for class in [w!("Shell_TrayWnd"), w!("Shell_SecondaryTrayWnd")] {
        let mut last = None;
        // SAFETY: walks siblings; a stale one ends the walk.
        while let Ok(next) = unsafe { FindWindowExW(None, last, class, None) } {
            if found.contains(&(next.0 as isize)) {
                break;
            }
            found.push(next.0 as isize);
            last = Some(next);
        }
    }
    found
}

/// Asynchronous, so a hung Explorer cannot hang us.
pub fn show(visible: bool) {
    for bar in taskbars().into_iter().filter(|b| is_visible(*b) != visible) {
        // SAFETY: accepts any value.
        let _ = unsafe { ShowWindowAsync(handle(bar), if visible { SW_SHOWNA } else { SW_HIDE }) };
    }
}
