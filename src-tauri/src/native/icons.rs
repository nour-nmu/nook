//! App icons as PNG data URLs.
use nook_core::image::{bgra_to_rgba, png_data_url};
use windows::core::{Owned, HSTRING};
use windows::Win32::Foundation::SIZE;
use windows::Win32::Graphics::Gdi::{
    CreateCompatibleDC, DeleteDC, GetDIBits, GetObjectW, BITMAP, BITMAPINFO, BITMAPINFOHEADER, DIB_RGB_COLORS, HBITMAP,
};
use windows::Win32::UI::Shell::{IShellItemImageFactory, SHCreateItemFromParsingName, SIIGBF_ICONONLY};

const SIZE_PX: i32 = 64;

/// `name` is anything the shell can parse: a file path or `shell:AppsFolder\<id>`. Call inside `com::sta`.
pub fn load(name: &str) -> Option<String> {
    // SAFETY: the bitmap is owned and freed on drop.
    let bitmap = unsafe {
        let item: IShellItemImageFactory = SHCreateItemFromParsingName(&HSTRING::from(name), None).ok()?;
        Owned::new(item.GetImage(SIZE { cx: SIZE_PX, cy: SIZE_PX }, SIIGBF_ICONONLY).ok()?)
    };
    let (width, height, mut pixels) = read(*bitmap)?;
    bgra_to_rgba(&mut pixels);
    png_data_url(width, height, &pixels)
}

fn read(bitmap: HBITMAP) -> Option<(u32, u32, Vec<u8>)> {
    let mut info = BITMAP::default();
    // SAFETY: `info` has the size passed.
    if unsafe { GetObjectW(bitmap.into(), size_of::<BITMAP>() as i32, Some((&raw mut info).cast())) } == 0 {
        return None;
    }
    let (width, height) = (info.bmWidth, info.bmHeight.abs());
    if !(1..=512).contains(&width) || !(1..=512).contains(&height) {
        return None;
    }
    let mut format = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: width,
            biHeight: -height, // top row first
            biPlanes: 1,
            biBitCount: 32,
            ..Default::default()
        },
        ..Default::default()
    };
    let mut pixels = vec![0u8; (width * height * 4) as usize];
    let out = Some(pixels.as_mut_ptr().cast());
    // SAFETY: 32 bpp rows need no padding, so the buffer holds exactly `height` rows. The DC is deleted again.
    let rows = unsafe {
        let dc = CreateCompatibleDC(None);
        let rows = GetDIBits(dc, bitmap, 0, height as u32, out, &mut format, DIB_RGB_COLORS);
        let _ = DeleteDC(dc);
        rows
    };
    (rows == height).then_some((width as u32, height as u32, pixels))
}
