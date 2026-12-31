//! Reading top-level windows. Handles travel between threads as `isize`; a stale one only makes calls fail.
use std::ffi::c_void;
use std::mem::size_of;

use nook_core::apps::{is_app_window, WindowFacts};
use nook_core::geom::{is_fullscreen, PxRect};
use windows::core::BOOL;
use windows::Win32::Foundation::{HWND, LPARAM, POINT, RECT};
use windows::Win32::Graphics::Dwm::{
    DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS, DWMWINDOWATTRIBUTE,
};
use windows::Win32::Graphics::Gdi::{
    ClientToScreen, GetMonitorInfoW, MonitorFromPoint, MONITORINFO, MONITOR_DEFAULTTOPRIMARY,
};
use windows::Win32::UI::HiDpi::{GetDpiForMonitor, GetDpiForWindow, MDT_EFFECTIVE_DPI};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetClassNameW, GetForegroundWindow, GetWindow, GetWindowLongPtrW, GetWindowRect, GetWindowTextLengthW,
    GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindow, IsWindowVisible, IsZoomed, GWL_EXSTYLE, GWL_STYLE,
    GW_OWNER, WS_CAPTION, WS_EX_APPWINDOW, WS_EX_TOOLWINDOW,
};

/// Shell surfaces that pass every other test but are not apps.
const SHELL_CLASSES: [&str; 6] = [
    "Progman",
    "WorkerW",
    "Shell_TrayWnd",
    "Shell_SecondaryTrayWnd",
    "XamlExplorerHostIslandWindow",
    "Windows.UI.Core.CoreWindow",
];

pub fn handle(hwnd: isize) -> HWND {
    HWND(hwnd as *mut c_void)
}

pub fn exists(hwnd: isize) -> bool {
    // SAFETY: accepts any value.
    hwnd != 0 && unsafe { IsWindow(Some(handle(hwnd))) }.as_bool()
}

pub fn is_visible(hwnd: isize) -> bool {
    // SAFETY: accepts any value.
    unsafe { IsWindowVisible(handle(hwnd)) }.as_bool()
}

pub fn is_minimised(hwnd: isize) -> bool {
    // SAFETY: accepts any value.
    unsafe { IsIconic(handle(hwnd)) }.as_bool()
}

pub fn foreground() -> isize {
    // SAFETY: no preconditions.
    unsafe { GetForegroundWindow() }.0 as isize
}

pub fn pid(hwnd: isize) -> u32 {
    let mut pid = 0;
    // SAFETY: `pid` outlives the call.
    unsafe { GetWindowThreadProcessId(handle(hwnd), Some(&mut pid)) };
    pid
}

pub fn class(hwnd: isize) -> String {
    let mut buf = [0u16; 64];
    // SAFETY: the slice carries its own length.
    let len = unsafe { GetClassNameW(handle(hwnd), &mut buf) };
    String::from_utf16_lossy(&buf[..len.max(0) as usize])
}

pub fn title(hwnd: isize) -> String {
    let mut buf = [0u16; 512];
    // SAFETY: the slice carries its own length.
    let len = unsafe { GetWindowTextW(handle(hwnd), &mut buf) };
    String::from_utf16_lossy(&buf[..len.max(0) as usize])
}

pub fn px(r: &RECT) -> PxRect {
    PxRect { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
}

fn attribute<T: Default>(hwnd: isize, which: DWMWINDOWATTRIBUTE) -> Option<T> {
    let mut value = T::default();
    // SAFETY: the pointer and size describe `value`, and callers pick the T documented for `which`.
    unsafe { DwmGetWindowAttribute(handle(hwnd), which, (&raw mut value).cast(), size_of::<T>() as u32) }.ok()?;
    Some(value)
}

/// Raw window rectangle, including invisible resize borders.
pub fn rect(hwnd: isize) -> Option<PxRect> {
    let mut r = RECT::default();
    // SAFETY: `r` outlives the call.
    unsafe { GetWindowRect(handle(hwnd), &mut r) }.ok()?;
    Some(px(&r))
}

/// The rectangle the user sees.
pub fn visible_rect(hwnd: isize) -> Option<PxRect> {
    attribute::<RECT>(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS).map(|r| px(&r)).or_else(|| rect(hwnd))
}

/// Screen position of the client area's top-left corner.
pub fn origin(hwnd: isize) -> Option<(i32, i32)> {
    let mut p = POINT::default();
    // SAFETY: `p` outlives the call.
    unsafe { ClientToScreen(handle(hwnd), &mut p) }.as_bool().then_some((p.x, p.y))
}

pub fn scale(hwnd: isize) -> f64 {
    // SAFETY: accepts any value and returns 0 for a bad one.
    match unsafe { GetDpiForWindow(handle(hwnd)) } {
        0 => 1.0,
        dpi => f64::from(dpi) / 96.0,
    }
}

/// Primary monitor rectangle and DPI.
pub fn primary_monitor() -> Option<(PxRect, u32)> {
    let mut info = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
    let (mut dpi, mut dpi_y) = (96, 96);
    // SAFETY: the primary monitor always contains the origin, and the out pointers outlive the calls.
    unsafe {
        let monitor = MonitorFromPoint(POINT::default(), MONITOR_DEFAULTTOPRIMARY);
        GetMonitorInfoW(monitor, &mut info).ok().ok()?;
        let _ = GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dpi, &mut dpi_y);
    }
    Some((px(&info.rcMonitor), dpi))
}

/// Work area of the monitor under a screen point.
pub fn work_area_at((x, y): (i32, i32)) -> Option<PxRect> {
    let mut info = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
    // SAFETY: `info` announces its size and outlives the call.
    unsafe { GetMonitorInfoW(MonitorFromPoint(POINT { x, y }, MONITOR_DEFAULTTOPRIMARY), &mut info) }.ok().ok()?;
    Some(px(&info.rcWork))
}

fn styles(hwnd: isize) -> (u32, u32) {
    // SAFETY: accepts any value and returns 0 for a bad one.
    unsafe { (GetWindowLongPtrW(handle(hwnd), GWL_STYLE) as u32, GetWindowLongPtrW(handle(hwnd), GWL_EXSTYLE) as u32) }
}

fn is_app(hwnd: isize) -> bool {
    if !is_visible(hwnd) {
        return false;
    }
    let (_, ex) = styles(hwnd);
    let facts = WindowFacts {
        visible: true,
        cloaked: attribute::<u32>(hwnd, DWMWA_CLOAKED).unwrap_or(0) != 0,
        tool: ex & WS_EX_TOOLWINDOW.0 != 0,
        app_window: ex & WS_EX_APPWINDOW.0 != 0,
        // SAFETY: both accept any value.
        owned: unsafe { GetWindow(handle(hwnd), GW_OWNER) }.is_ok_and(|o| !o.is_invalid()),
        titled: unsafe { GetWindowTextLengthW(handle(hwnd)) } > 0,
    };
    is_app_window(facts) && !SHELL_CLASSES.contains(&class(hwnd).as_str())
}

/// Every top-level window, front to back.
pub fn all() -> Vec<isize> {
    unsafe extern "system" fn collect(hwnd: HWND, list: LPARAM) -> BOOL {
        // SAFETY: `list` is the Vec below, alive and unshared for the whole enumeration.
        unsafe { &mut *(list.0 as *mut Vec<isize>) }.push(hwnd.0 as isize);
        true.into()
    }
    let mut list: Vec<isize> = Vec::with_capacity(256);
    // SAFETY: EnumWindows only calls back during this call.
    let _ = unsafe { EnumWindows(Some(collect), LPARAM(&raw mut list as isize)) };
    list
}

/// Normal app windows, front to back, minimised ones included.
pub fn apps() -> Vec<isize> {
    all().into_iter().filter(|h| is_app(*h)).collect()
}

/// Whether an app is full screen on `monitor`: the foreground window if it is there, else the front-most one there.
pub fn fullscreen_on(monitor: &PxRect, foreground: isize, apps: &[isize]) -> bool {
    let here = |h: &isize| !is_minimised(*h) && rect(*h).is_some_and(|r| monitor.contains_center_of(&r));
    let front = Some(foreground)
        .filter(|h| exists(*h) && is_visible(*h) && here(h) && !SHELL_CLASSES.contains(&class(*h).as_str()))
        .or_else(|| apps.iter().copied().find(here));
    front.is_some_and(|h| {
        let captioned = styles(h).0 & WS_CAPTION.0 == WS_CAPTION.0;
        // SAFETY: accepts any value.
        let maximised = unsafe { IsZoomed(handle(h)) }.as_bool();
        rect(h).is_some_and(|r| is_fullscreen(&r, monitor, maximised, captioned))
    })
}
