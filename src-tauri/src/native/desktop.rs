//! Placing the wallpaper window behind the desktop icons.
//!
//! Classic layout: a top-level WorkerW hosts the icons (SHELLDLL_DefView) and the next WorkerW is the empty layer
//! behind them. Windows 11 24H2 and later: Progman hosts the icons and a WorkerW below them, and the wallpaper has to
//! be a layered child between the two.
use nook_core::geom::PxRect;
use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, POINT, WPARAM};
use windows::Win32::Graphics::Gdi::{
    MapWindowPoints, RedrawWindow, RDW_ALLCHILDREN, RDW_ERASE, RDW_INVALIDATE, RDW_UPDATENOW,
};
use windows::Win32::UI::WindowsAndMessaging::{
    FindWindowExW, FindWindowW, GetAncestor, GetWindow, SendMessageTimeoutW, SetLayeredWindowAttributes, SetParent,
    SetWindowLongPtrW, SetWindowPos, GA_PARENT, GWL_EXSTYLE, GWL_STYLE, GW_HWNDNEXT, HWND_BOTTOM, LWA_ALPHA,
    SMTO_ABORTIFHUNG, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, WS_CHILD,
    WS_CLIPCHILDREN, WS_CLIPSIBLINGS, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TRANSPARENT,
};

use super::window::{all, exists, handle, is_visible, rect};

/// Undocumented but long-standing: asks Progman to create the layer behind the icons.
const SPAWN_WORKER: u32 = 0x052C;

#[derive(Clone, Copy)]
pub struct Host {
    parent: isize,
    /// 24H2 layout only: the icons to stay below and the WorkerW to stay above.
    between: Option<(isize, isize)>,
}

fn child(parent: isize, class: PCWSTR) -> Option<isize> {
    // SAFETY: a stale parent only makes the search fail.
    unsafe { FindWindowExW(Some(handle(parent)), None, class, None) }.ok().map(|h| h.0 as isize)
}

fn find_host(monitor: &PxRect) -> Option<Host> {
    // SAFETY: plain lookup and a bounded cross-process message.
    let progman = unsafe {
        let progman = FindWindowW(w!("Progman"), None).ok()?;
        SendMessageTimeoutW(progman, SPAWN_WORKER, WPARAM(0xD), LPARAM(1), SMTO_ABORTIFHUNG, 1000, None);
        progman.0 as isize
    };
    if let (Some(icons), Some(worker)) = (child(progman, w!("SHELLDLL_DefView")), child(progman, w!("WorkerW"))) {
        return Some(Host { parent: progman, between: Some((icons, worker)) });
    }
    let icons_host = all().into_iter().find(|h| child(*h, w!("SHELLDLL_DefView")).is_some())?;
    // SAFETY: a stale sibling only makes the search fail.
    let worker = unsafe { FindWindowExW(None, Some(handle(icons_host)), w!("WorkerW"), None) }.ok()?.0 as isize;
    // Explorer owns other, unrelated WorkerW windows. The right one is visible and covers the screen.
    let covers = is_visible(worker) && rect(worker).is_some_and(|r| r.covers(monitor));
    covers.then_some(Host { parent: worker, between: None })
}

/// Parents the still hidden window behind the icons. None leaves it hidden.
pub fn attach(hwnd: isize, monitor: &PxRect) -> Option<Host> {
    let host = find_host(monitor)?;
    let mut ex = WS_EX_NOACTIVATE | WS_EX_TRANSPARENT;
    if host.between.is_some() {
        ex |= WS_EX_LAYERED;
    }
    let flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED;
    // SAFETY: style changes on our own window, then a reparent whose result is checked.
    unsafe {
        let h = handle(hwnd);
        SetWindowLongPtrW(h, GWL_STYLE, (WS_CHILD | WS_CLIPSIBLINGS | WS_CLIPCHILDREN).0 as isize);
        SetWindowLongPtrW(h, GWL_EXSTYLE, ex.0 as isize);
        if host.between.is_some() {
            SetLayeredWindowAttributes(h, COLORREF(0), 255, LWA_ALPHA).ok()?;
        }
        SetParent(h, Some(handle(host.parent))).ok()?;
        let _ = SetWindowPos(h, None, 0, 0, 0, 0, flags);
    }
    is_attached(hwnd, &host).then_some(host)
}

pub fn is_attached(hwnd: isize, host: &Host) -> bool {
    // SAFETY: accepts any value.
    exists(host.parent) && unsafe { GetAncestor(handle(hwnd), GA_PARENT) }.0 as isize == host.parent
}

/// Covers the monitor and restores the order icons > wallpaper > WorkerW when Explorer shuffled it.
pub fn arrange(hwnd: isize, host: &Host, monitor: &PxRect) {
    let h = handle(hwnd);
    // SAFETY: plain calls; stale handles only make them fail.
    unsafe {
        if rect(hwnd).as_ref() != Some(monitor) {
            let mut at = [POINT { x: monitor.left, y: monitor.top }];
            MapWindowPoints(None, Some(handle(host.parent)), &mut at);
            let flags = SWP_NOZORDER | SWP_NOACTIVATE;
            let _ = SetWindowPos(h, None, at[0].x, at[0].y, monitor.width(), monitor.height(), flags);
        }
        let Some((icons, worker)) = host.between else { return };
        let next = GetWindow(handle(icons), GW_HWNDNEXT).map_or(0, |n| n.0 as isize);
        if next != hwnd {
            let stack = |what: HWND, after: HWND| {
                let _ = SetWindowPos(what, Some(after), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
            };
            stack(h, handle(icons));
            stack(handle(worker), HWND_BOTTOM);
        }
    }
}

/// Repaints the user's own wallpaper where ours was.
pub fn repaint(host: &Host) {
    let below = host.between.map_or(host.parent, |(_, worker)| worker);
    let flags = RDW_INVALIDATE | RDW_ERASE | RDW_UPDATENOW | RDW_ALLCHILDREN;
    // SAFETY: plain call; a stale handle only makes it fail.
    let _ = unsafe { RedrawWindow(Some(handle(below)), None, None, flags) };
}
