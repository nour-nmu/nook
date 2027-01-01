//! The user's own Windows wallpaper, which shows when Nook's is switched off. It is only ever read.
use std::fs;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use nook_core::image::Picture;
use windows::Win32::Graphics::Gdi::{GetSysColor, COLOR_DESKTOP};
use windows::Win32::UI::WindowsAndMessaging::{
    SystemParametersInfoW, SPI_GETDESKWALLPAPER, SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS,
};

/// Far above any wallpaper. The page reads the picture into memory.
const MAX_BYTES: u64 = 64 << 20;

/// What Windows shows. It differs whenever there is something new to see.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Backdrop {
    Picture { file: PathBuf, changed: Option<SystemTime> },
    Color([u8; 3]),
}

fn chosen() -> Option<PathBuf> {
    let mut path = [0u16; 1024];
    // SAFETY: the buffer is as long as the size says, in characters.
    unsafe {
        SystemParametersInfoW(
            SPI_GETDESKWALLPAPER,
            path.len() as u32,
            Some(path.as_mut_ptr().cast()),
            SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
        )
        .ok()?;
    }
    let len = path.iter().position(|c| *c == 0)?;
    (len > 0).then(|| PathBuf::from(String::from_utf16_lossy(&path[..len])))
}

fn picture(file: PathBuf) -> Option<Backdrop> {
    let info = fs::metadata(&file).ok().filter(|m| m.is_file() && (1..=MAX_BYTES).contains(&m.len()))?;
    Some(Backdrop::Picture { file, changed: info.modified().ok() })
}

/// Windows keeps a copy of the picture it shows, also for slide shows and after the original was deleted.
pub fn current(roaming: &Path) -> Backdrop {
    let copy = roaming.join("Microsoft\\Windows\\Themes\\TranscodedWallpaper");
    chosen().and_then(|original| picture(copy).or_else(|| picture(original))).unwrap_or_else(|| {
        // SAFETY: takes no pointers.
        let [r, g, b, _] = unsafe { GetSysColor(COLOR_DESKTOP) }.to_le_bytes();
        Backdrop::Color([r, g, b])
    })
}

impl Backdrop {
    /// An image file, whatever Windows shows.
    pub fn bytes(&self) -> Result<Vec<u8>, String> {
        match self {
            Backdrop::Picture { file, .. } => fs::read(file).map_err(|e| e.to_string()),
            Backdrop::Color([r, g, b]) => Picture { width: 1, height: 1, rgba: vec![*r, *g, *b, 255] }
                .to_png()
                .ok_or_else(|| "the colour could not be drawn".into()),
        }
    }
}
