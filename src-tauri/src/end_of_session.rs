//! Sign-out and shutdown end the process without the usual exit event, so undo our changes when Windows announces it.
use tauri::AppHandle;
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::UI::Shell::{DefSubclassProc, SetWindowSubclass};
use windows::Win32::UI::WindowsAndMessaging::WM_ENDSESSION;

use crate::native::window::handle;
use crate::nook::{self, Nook};

unsafe extern "system" fn session_proc(h: HWND, msg: u32, w: WPARAM, l: LPARAM, _id: usize, nook: usize) -> LRESULT {
    if msg == WM_ENDSESSION && w.0 != 0 {
        // SAFETY: `nook` is the leaked Arc from `watch`.
        crate::put_everything_back(unsafe { &*(nook as *const Nook) });
    }
    // SAFETY: forwards exactly what was received.
    unsafe { DefSubclassProc(h, msg, w, l) }
}

/// Call on the window's own thread.
pub fn watch(hwnd: isize, app: &AppHandle) {
    // The window lives as long as the process, and so may its data.
    let nook = std::sync::Arc::into_raw(nook::of(app)) as usize;
    // SAFETY: a static procedure and data that is never freed.
    if !unsafe { SetWindowSubclass(handle(hwnd), Some(session_proc), 2, nook) }.as_bool() {
        crate::log::warn("watch for shutdown", "SetWindowSubclass failed");
    }
}
