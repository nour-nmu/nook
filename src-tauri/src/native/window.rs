//! Reading top-level windows. Handles travel between threads as `isize`; a stale one only makes calls fail.
use std::ffi::c_void;
use std::mem::size_of;

use nook_core::apps::{file_name, is_app_window, WindowFacts};
use nook_core::fullscreen::{Role, Seen, Traits};
use nook_core::geom::PxRect;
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
    EnumWindows, GetClassNameW, GetForegroundWindow, GetLayeredWindowAttributes, GetWindow, GetWindowLongPtrW,
    GetWindowRect, GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindow, IsWindowVisible,
    IsZoomed, GWL_EXSTYLE, GWL_STYLE, GW_OWNER, LAYERED_WINDOW_ATTRIBUTES_FLAGS, LWA_ALPHA, LWA_COLORKEY,
    WINDOW_EX_STYLE, WS_CAPTION, WS_EX_APPWINDOW, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TOPMOST,
    WS_EX_TRANSPARENT, WS_THICKFRAME,
};

use super::process;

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

/// True for a layered window that is not plainly opaque. Only windows blended as a whole report their opacity.
fn is_see_through(hwnd: isize) -> bool {
    let (mut alpha, mut flags) = (0, LAYERED_WINDOW_ATTRIBUTES_FLAGS(0));
    // SAFETY: the out pointers outlive the call.
    let known = unsafe { GetLayeredWindowAttributes(handle(hwnd), None, Some(&mut alpha), Some(&mut flags)) }.is_ok();
    !known || flags.contains(LWA_COLORKEY) || (flags.contains(LWA_ALPHA) && alpha < 255)
}

fn look(hwnd: isize) -> Option<Seen> {
    if !is_visible(hwnd) {
        return None;
    }
    let (style, ex) = styles(hwnd);
    let has = |flag: WINDOW_EX_STYLE| ex & flag.0 != 0;
    let class = class(hwnd);
    let role = Role::of(Traits {
        own: pid(hwnd) == std::process::id(),
        class: &class,
        tool: has(WS_EX_TOOLWINDOW),
        no_activate: has(WS_EX_NOACTIVATE),
        click_through: has(WS_EX_TRANSPARENT),
        see_through: has(WS_EX_LAYERED) && is_see_through(hwnd),
    });
    let cloaked = attribute::<u32>(hwnd, DWMWA_CLOAKED).unwrap_or(0) != 0;
    let facts = WindowFacts {
        visible: true,
        cloaked,
        tool: has(WS_EX_TOOLWINDOW),
        app_window: has(WS_EX_APPWINDOW),
        // SAFETY: both accept any value.
        owned: unsafe { GetWindow(handle(hwnd), GW_OWNER) }.is_ok_and(|o| !o.is_invalid()),
        titled: unsafe { GetWindowTextLengthW(handle(hwnd)) } > 0,
    };
    Some(Seen {
        id: hwnd,
        role,
        rect: rect(hwnd)?,
        hidden: cloaked || is_minimised(hwnd),
        topmost: has(WS_EX_TOPMOST),
        // SAFETY: accepts any value.
        maximised: unsafe { IsZoomed(handle(hwnd)) }.as_bool(),
        framed: style & WS_CAPTION.0 == WS_CAPTION.0 || style & WS_THICKFRAME.0 != 0,
        app: is_app_window(facts) && !matches!(role, Role::Desktop | Role::Shell),
    })
}

/// A window for the log, without its title, which can be private.
pub fn describe(hwnd: isize) -> String {
    let path = process::path(pid(hwnd)).unwrap_or_default();
    let (style, ex) = styles(hwnd);
    let r = rect(hwnd).unwrap_or_default();
    let (class, exe) = (class(hwnd), file_name(&path));
    format!("{exe}, class {class}, {}x{}, style {style:#010x}, extended {ex:#010x}", r.width(), r.height())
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

/// Every visible top-level window, front to back, minimised ones included.
pub fn seen() -> Vec<Seen> {
    all().into_iter().filter_map(look).collect()
}

/// Normal app windows, front to back, minimised ones included.
pub fn apps() -> Vec<isize> {
    seen().into_iter().filter(|w| w.app).map(|w| w.id).collect()
}
