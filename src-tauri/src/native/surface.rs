//! The transparent windows. After creation they are driven with Win32 only: tao rewrites the whole style and
//! re-activates the window whenever one of its flags changes, which would steal focus on every hover.
use std::sync::atomic::{AtomicBool, Ordering};

use nook_core::geom::PxRect;
use windows::core::w;
use windows::Win32::Foundation::{HANDLE, HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::Graphics::Dwm::{
    DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DONOTROUND,
};
use windows::Win32::UI::Shell::{DefSubclassProc, SetWindowSubclass};
use windows::Win32::UI::WindowsAndMessaging::{
    GetWindow, GetWindowLongPtrW, SetPropW, SetWindowLongPtrW, SetWindowPos, ShowWindow, GWL_EXSTYLE, GWL_STYLE,
    GW_HWNDPREV, HWND_BOTTOM, HWND_TOPMOST, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER,
    SW_HIDE, SW_SHOWNOACTIVATE, WINDOWPOS, WM_WINDOWPOSCHANGING, WS_CLIPCHILDREN, WS_CLIPSIBLINGS, WS_EX_LAYERED,
    WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT, WS_POPUP,
};

use super::window::{all, class, handle, is_visible, rect};
use crate::log::OrWarn;

const CLICK_THROUGH: isize = (WS_EX_LAYERED.0 | WS_EX_TRANSPARENT.0) as isize;

/// True while "Show desktop" has raised the desktop and the widgets float above it.
static RAISED: AtomicBool = AtomicBool::new(false);

/// Turns a freshly created hidden window into a borderless surface without a taskbar or Alt+Tab entry.
pub fn configure(hwnd: isize, activates: bool, click_through: bool) {
    let mut ex = WS_EX_TOOLWINDOW.0 as isize;
    if click_through {
        ex |= CLICK_THROUGH;
    }
    if !activates {
        ex |= WS_EX_NOACTIVATE.0 as isize;
    }
    let (corners, border) = (DWMWCP_DONOTROUND, DWMWA_COLOR_NONE);
    let flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED;
    // SAFETY: plain style and attribute writes on our own window; the attribute pointers match their sizes.
    unsafe {
        let h = handle(hwnd);
        SetWindowLongPtrW(h, GWL_STYLE, (WS_POPUP | WS_CLIPSIBLINGS | WS_CLIPCHILDREN).0 as isize);
        SetWindowLongPtrW(h, GWL_EXSTYLE, ex);
        let _ = SetWindowPos(h, None, 0, 0, 0, 0, flags);
        // Both attributes are new in Windows 11; Windows 10 has nothing to turn off.
        let size = size_of::<u32>() as u32;
        let _ = DwmSetWindowAttribute(h, DWMWA_WINDOW_CORNER_PREFERENCE, (&raw const corners).cast(), size);
        let _ = DwmSetWindowAttribute(h, DWMWA_BORDER_COLOR, (&raw const border).cast(), size);
        // Tells the shell that this monitor-sized window is not a full-screen app.
        SetPropW(h, w!("NonRudeHWND"), Some(HANDLE(1 as _))).or_warn("mark surface");
    }
}

/// Moves the window onto the monitor when it is not exactly there yet.
pub fn fit(hwnd: isize, monitor: &PxRect) {
    if rect(hwnd).as_ref() == Some(monitor) {
        return;
    }
    let flags = SWP_NOZORDER | SWP_NOACTIVATE;
    // SAFETY: plain call on our own window.
    unsafe { SetWindowPos(handle(hwnd), None, monitor.left, monitor.top, monitor.width(), monitor.height(), flags) }
        .or_warn("place surface");
}

pub fn show(hwnd: isize, visible: bool) {
    if is_visible(hwnd) != visible {
        // SAFETY: accepts any value.
        let _ = unsafe { ShowWindow(handle(hwnd), if visible { SW_SHOWNOACTIVATE } else { SW_HIDE }) };
    }
}

fn restack(hwnd: isize, after: HWND) {
    // SAFETY: plain call on our own window.
    unsafe { SetWindowPos(handle(hwnd), Some(after), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE) }
        .or_warn("stack surface");
}

pub fn keep_on_top(hwnd: isize) {
    restack(hwnd, HWND_TOPMOST);
}

pub fn is_click_through(hwnd: isize) -> bool {
    // SAFETY: accepts any value.
    let ex = unsafe { GetWindowLongPtrW(handle(hwnd), GWL_EXSTYLE) };
    ex & WS_EX_TRANSPARENT.0 as isize != 0
}

pub fn set_click_through(hwnd: isize, on: bool) {
    // SAFETY: plain style change on our own window.
    unsafe {
        let ex = GetWindowLongPtrW(handle(hwnd), GWL_EXSTYLE);
        SetWindowLongPtrW(handle(hwnd), GWL_EXSTYLE, if on { ex | CLICK_THROUGH } else { ex & !CLICK_THROUGH });
    }
}

unsafe extern "system" fn bottom_proc(hwnd: HWND, msg: u32, w: WPARAM, l: LPARAM, _id: usize, _data: usize) -> LRESULT {
    if msg == WM_WINDOWPOSCHANGING && !RAISED.load(Ordering::Relaxed) {
        // SAFETY: for this message `l` is the WINDOWPOS being negotiated.
        let pos = unsafe { &mut *(l.0 as *mut WINDOWPOS) };
        pos.hwndInsertAfter = HWND_BOTTOM;
        pos.flags &= !SWP_NOZORDER;
    }
    // SAFETY: forwards exactly what was received.
    unsafe { DefSubclassProc(hwnd, msg, w, l) }
}

/// Keeps the widgets at the bottom of the z-order even when clicked. Call on the window's own thread.
pub fn pin_to_bottom(hwnd: isize) {
    RAISED.store(false, Ordering::Relaxed);
    // SAFETY: the procedure is static, and Windows drops the subclass together with the window.
    let ok = unsafe { SetWindowSubclass(handle(hwnd), Some(bottom_proc), 1, 0) };
    if !ok.as_bool() {
        crate::log::warn("pin widgets", "SetWindowSubclass failed");
    }
    restack(hwnd, HWND_BOTTOM);
}

/// "Show desktop" lifts the desktop above every normal window, widgets included, so follow it up and back down.
/// Returns true when the widgets were just raised.
pub fn follow_show_desktop(hwnd: isize, foreground: isize, foreground_is_ours: bool) -> bool {
    let on_desktop = matches!(class(foreground).as_str(), "Progman" | "WorkerW");
    let raised = RAISED.load(Ordering::Relaxed);
    if raised && foreground != 0 && !on_desktop && !foreground_is_ours {
        RAISED.store(false, Ordering::Relaxed);
        restack(hwnd, HWND_BOTTOM);
    } else if !raised && on_desktop && is_above(foreground, hwnd) {
        RAISED.store(true, Ordering::Relaxed);
        restack(hwnd, HWND_TOPMOST);
        return true;
    }
    false
}

fn is_above(upper: isize, lower: isize) -> bool {
    let mut h = handle(lower);
    // The bound protects against the order changing while we walk it.
    for _ in 0..all().len() + 64 {
        // SAFETY: accepts any value.
        match unsafe { GetWindow(h, GW_HWNDPREV) } {
            Ok(prev) if prev.0 as isize == upper => return true,
            Ok(prev) if !prev.is_invalid() => h = prev,
            _ => return false,
        }
    }
    false
}
