//! The user's own cursor. System cursors set this way last until sign-out at most; the registry is never touched.
use std::fs;
use std::path::Path;

use nook_core::cursor::{draw, Cursor};
use nook_core::image::Picture;
use windows::core::{Owned, HSTRING};
use windows::Win32::Graphics::Gdi::CreateBitmap;
use windows::Win32::UI::WindowsAndMessaging::{
    CreateIconIndirect, DestroyCursor, LoadImageW, SetSystemCursor, SystemParametersInfoW, HCURSOR, ICONINFO,
    IMAGE_CURSOR, LR_LOADFROMFILE, OCR_HAND, OCR_NORMAL, SPI_SETCURSORS, SYSTEM_CURSOR_ID,
    SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS,
};

use crate::log::OrWarn;

/// Far more than any cursor needs, and small enough to read and decode in passing.
const MAX_FILE: u64 = 32 << 20;
const MAX_SIDE: u32 = 2048;

struct Handle(HCURSOR);

impl Drop for Handle {
    fn drop(&mut self) {
        // SAFETY: the handle is ours until SetSystemCursor takes it, which forgets this wrapper.
        let _ = unsafe { DestroyCursor(self.0) };
    }
}

/// A cursor that is ready to be used, with nothing changed yet.
pub struct Loaded(Vec<(Handle, SYSTEM_CURSOR_ID)>);

/// A picture replaces both the arrow and the hand. A cursor file is an arrow only.
pub fn load(media: &Path, cursor: &Cursor, dpi: u32) -> Result<Loaded, String> {
    let (path, size) = (media.join(&cursor.file), cursor.pixels(dpi));
    let len = fs::metadata(&path).map_err(|e| e.to_string())?.len();
    if len > MAX_FILE {
        return Err("the file is too large for a cursor".into());
    }
    if !cursor.is_picture() {
        return Ok(Loaded(vec![(from_file(&path, size).map_err(|e| e.to_string())?, OCR_NORMAL)]));
    }
    let bytes = fs::read(&path).map_err(|e| e.to_string())?;
    let picture = Picture::decode_png(&bytes, MAX_SIDE).ok_or("the picture cannot be read")?;
    let make = |id| from_picture(&picture, size, cursor.hot).map(|c| (c, id)).map_err(|e| e.to_string());
    [OCR_NORMAL, OCR_HAND].into_iter().map(make).collect::<Result<_, _>>().map(Loaded)
}

fn from_file(path: &Path, size: u32) -> windows::core::Result<Handle> {
    let (path, side) = (HSTRING::from(path), size as i32);
    // SAFETY: the path outlives the call. Without LR_SHARED the cursor belongs to us.
    unsafe { LoadImageW(None, &path, IMAGE_CURSOR, side, side, LR_LOADFROMFILE) }.map(|h| Handle(HCURSOR(h.0)))
}

fn from_picture(picture: &Picture, size: u32, hot: (f64, f64)) -> windows::core::Result<Handle> {
    let bitmap = draw(picture, size, hot);
    let side = size as i32;
    // One bit per pixel, rows padded to 16 bits. All zero: the colour bitmap's alpha decides.
    let mask = vec![0u8; (size.div_ceil(16) * 2 * size) as usize];
    // SAFETY: the bitmaps are read from buffers of exactly the described size and freed on drop, because
    // CreateIconIndirect copies them.
    unsafe {
        let color = Owned::new(CreateBitmap(side, side, 1, 32, Some(bitmap.bgra.as_ptr().cast())));
        let mask = Owned::new(CreateBitmap(side, side, 1, 1, Some(mask.as_ptr().cast())));
        let info = ICONINFO {
            fIcon: false.into(),
            xHotspot: bitmap.hotspot.0,
            yHotspot: bitmap.hotspot.1,
            hbmMask: *mask,
            hbmColor: *color,
        };
        CreateIconIndirect(&info).map(|icon| Handle(HCURSOR(icon.0)))
    }
}

impl Loaded {
    /// Only `guard` calls this, so that it is always undone.
    pub fn apply(self) -> windows::core::Result<()> {
        if self.0.len() == 1 {
            // An earlier picture may still be the hand.
            restore();
        }
        for (cursor, id) in self.0 {
            // SAFETY: a live cursor of ours. The system owns it from here on.
            unsafe { SetSystemCursor(cursor.0, id) }?;
            std::mem::forget(cursor);
        }
        Ok(())
    }
}

/// Reloads the user's own cursors from their settings.
pub fn restore() {
    // SAFETY: this action takes no pointer. No flags, so nothing is written.
    unsafe { SystemParametersInfoW(SPI_SETCURSORS, 0, None, SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0)) }
        .or_warn("restore cursors");
}
