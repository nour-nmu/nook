//! Night light through the display gamma ramps. Only `guard` calls this, so that it is always undone.
use std::sync::Mutex;

use nook_core::panel::{warm_ramp, Ramp};
use windows::core::PCWSTR;
use windows::Win32::Graphics::Gdi::{
    CreateDCW, DeleteDC, EnumDisplayDevicesW, DISPLAY_DEVICEW, DISPLAY_DEVICE_ATTACHED_TO_DESKTOP, HDC,
};
use windows::Win32::UI::ColorSystem::{GetDeviceGammaRamp, SetDeviceGammaRamp};

use crate::lock;

/// Ramps from before the first change, such as a colour calibration.
static ORIGINAL: Mutex<Vec<([u16; 32], Ramp)>> = Mutex::new(Vec::new());

fn for_each_display(mut f: impl FnMut(HDC, [u16; 32])) {
    for index in 0.. {
        let mut device = DISPLAY_DEVICEW { cb: size_of::<DISPLAY_DEVICEW>() as u32, ..Default::default() };
        // SAFETY: `device` announces its size and holds NUL terminated names. The DC is deleted again.
        unsafe {
            if !EnumDisplayDevicesW(None, index, &mut device, 0).as_bool() {
                return;
            }
            if !device.StateFlags.contains(DISPLAY_DEVICE_ATTACHED_TO_DESKTOP) {
                continue;
            }
            let dc = CreateDCW(PCWSTR(device.DeviceName.as_ptr()), None, None, None);
            if !dc.is_invalid() {
                f(dc, device.DeviceName);
                let _ = DeleteDC(dc);
            }
        }
    }
}

fn set(dc: HDC, ramp: &Ramp) -> bool {
    // SAFETY: a ramp is exactly the 3 x 256 words the call reads.
    unsafe { SetDeviceGammaRamp(dc, (ramp as *const Ramp).cast()) }.as_bool()
}

/// Returns whether any display took the ramp.
pub fn apply(warmth: f64) -> bool {
    let ramp = warm_ramp(warmth);
    let mut original = lock(&ORIGINAL);
    let mut any = false;
    for_each_display(|dc, name| {
        let mut now: Ramp = [[0; 256]; 3];
        // SAFETY: a ramp is exactly the 3 x 256 words the call writes.
        let known = unsafe { GetDeviceGammaRamp(dc, (&raw mut now).cast()) }.as_bool();
        if known && !original.iter().any(|(n, _)| *n == name) {
            original.push((name, now));
        }
        // Setting a ramp can make the picture hitch, so only when it is needed.
        any |= (known && now == ramp) || set(dc, &ramp);
    });
    any
}

/// Back to what each display had, or to neutral after a crash.
pub fn restore() {
    let original = std::mem::take(&mut *lock(&ORIGINAL));
    for_each_display(|dc, name| {
        let before = original.iter().find(|(n, _)| *n == name).map(|(_, ramp)| *ramp);
        set(dc, &before.unwrap_or_else(|| warm_ramp(0.0)));
    });
}
