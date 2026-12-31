//! The heart cursor. System cursors set this way last until sign-out at most; the registry is never touched.
use nook_core::cursor::heart;
use windows::core::Owned;
use windows::Win32::Graphics::Gdi::CreateBitmap;
use windows::Win32::UI::HiDpi::GetSystemMetricsForDpi;
use windows::Win32::UI::WindowsAndMessaging::{
    CreateIconIndirect, SetSystemCursor, SystemParametersInfoW, HCURSOR, ICONINFO, OCR_HAND, OCR_NORMAL, SM_CXCURSOR,
    SPI_SETCURSORS, SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS,
};

use crate::log::OrWarn;

pub fn apply(rgb: [u8; 3], dpi: u32) -> windows::core::Result<()> {
    // SAFETY: no preconditions; 0 means failure.
    let size = match unsafe { GetSystemMetricsForDpi(SM_CXCURSOR, dpi) } {
        n @ 16..=256 => n,
        _ => 32,
    };
    let bitmap = heart(size as u32, rgb);
    // One bit per pixel, rows padded to 16 bits. All zero: the colour bitmap's alpha decides.
    let mask = vec![0u8; (bitmap.size.div_ceil(16) * 2 * bitmap.size) as usize];
    for id in [OCR_NORMAL, OCR_HAND] {
        // SAFETY: the bitmaps are read from buffers of exactly the described size and freed on drop
        // (CreateIconIndirect copies them). SetSystemCursor takes ownership of the cursor.
        unsafe {
            let color = Owned::new(CreateBitmap(size, size, 1, 32, Some(bitmap.bgra.as_ptr().cast())));
            let mask = Owned::new(CreateBitmap(size, size, 1, 1, Some(mask.as_ptr().cast())));
            let info = ICONINFO {
                fIcon: false.into(),
                xHotspot: bitmap.hotspot,
                yHotspot: bitmap.hotspot,
                hbmMask: *mask,
                hbmColor: *color,
            };
            SetSystemCursor(HCURSOR(CreateIconIndirect(&info)?.0), id)?;
        }
    }
    Ok(())
}

/// Reloads the user's own cursors from their settings.
pub fn restore() {
    // SAFETY: this action takes no pointer. No flags, so nothing is written.
    unsafe { SystemParametersInfoW(SPI_SETCURSORS, 0, None, SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0)) }
        .or_warn("restore cursors");
}
