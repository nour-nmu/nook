//! Clipboard history. Memory only, and only what programs allow to be recorded.
use nook_core::clips::{Clip, Content};
use nook_core::image::{data_url, Picture};
use tauri::{AppHandle, Manager};
use windows::core::{w, Result, PCWSTR};
use windows::Win32::Foundation::{GlobalFree, HANDLE, HGLOBAL, HWND};
use windows::Win32::System::DataExchange::{
    CloseClipboard, EmptyClipboard, GetClipboardData, GetClipboardSequenceNumber, IsClipboardFormatAvailable,
    OpenClipboard, RegisterClipboardFormatW, SetClipboardData,
};
use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE};
use windows::Win32::System::Ole::{CF_DIB, CF_UNICODETEXT};

use crate::commands::{run, Reply};
use crate::lock;
use crate::log::OrWarn;
use crate::nook::{emit, Nook};

const MAX_TEXT_BYTES: usize = 1024 * 1024;
const MAX_IMAGE_BYTES: usize = 160 * 1024 * 1024;
const THUMB_PX: u32 = 256;

/// The open clipboard. Other programs cannot use it until this is dropped.
struct Open;

impl Open {
    fn new(owner: Option<HWND>) -> Option<Self> {
        for _ in 0..8 {
            // SAFETY: balanced by CloseClipboard in Drop, on this same thread.
            if unsafe { OpenClipboard(owner) }.is_ok() {
                return Some(Open);
            }
            std::thread::sleep(std::time::Duration::from_millis(15));
        }
        None
    }

    fn has(&self, format: u32) -> bool {
        // SAFETY: accepts any value.
        unsafe { IsClipboardFormatAvailable(format) }.is_ok()
    }

    fn bytes(&self, format: u32, max: usize) -> Option<Vec<u8>> {
        // SAFETY: the clipboard owns the memory and it stays valid while open. Its real size bounds the copy.
        unsafe {
            let memory = HGLOBAL(GetClipboardData(format).ok()?.0);
            let size = GlobalSize(memory);
            if size == 0 || size > max {
                return None;
            }
            let data = GlobalLock(memory).cast::<u8>();
            if data.is_null() {
                return None;
            }
            let bytes = std::slice::from_raw_parts(data, size).to_vec();
            let _ = GlobalUnlock(memory);
            Some(bytes)
        }
    }

    fn put(&self, format: u32, bytes: &[u8]) -> Result<()> {
        // SAFETY: the block has the size copied into it. On success the clipboard owns it, otherwise it is freed.
        unsafe {
            let memory = GlobalAlloc(GMEM_MOVEABLE, bytes.len())?;
            let data = GlobalLock(memory).cast::<u8>();
            if data.is_null() {
                let _ = GlobalFree(Some(memory));
                return Err(windows::core::Error::from_thread());
            }
            std::ptr::copy_nonoverlapping(bytes.as_ptr(), data, bytes.len());
            let _ = GlobalUnlock(memory);
            SetClipboardData(format, Some(HANDLE(memory.0))).map(|_| ()).inspect_err(|_| {
                let _ = GlobalFree(Some(memory));
            })
        }
    }
}

impl Drop for Open {
    fn drop(&mut self) {
        // SAFETY: opened in `new`.
        let _ = unsafe { CloseClipboard() };
    }
}

fn format(name: PCWSTR) -> u32 {
    // SAFETY: static string. Registering twice returns the same number.
    unsafe { RegisterClipboardFormatW(name) }
}

/// Password managers mark what they copy with one of these.
fn is_private(open: &Open) -> bool {
    let excluded = [w!("ExcludeClipboardContentFromMonitorProcessing"), w!("Clipboard Viewer Ignore")];
    if excluded.into_iter().any(|name| open.has(format(name))) {
        return true;
    }
    let history = format(w!("CanIncludeInClipboardHistory"));
    // Present but unreadable counts as a no.
    open.has(history) && open.bytes(history, 1024).is_none_or(|b| b.iter().take(4).all(|v| *v == 0))
}

enum Raw {
    Text(String),
    Dib(Vec<u8>),
}

fn read() -> Option<Raw> {
    let open = Open::new(None)?;
    if is_private(&open) {
        return None;
    }
    if let Some(bytes) = open.bytes(CF_UNICODETEXT.0.into(), MAX_TEXT_BYTES) {
        let units: Vec<u16> =
            bytes.as_chunks::<2>().0.iter().map(|b| u16::from_le_bytes(*b)).take_while(|u| *u != 0).collect();
        let text = String::from_utf16_lossy(&units);
        return (!text.trim().is_empty()).then_some(Raw::Text(text));
    }
    open.bytes(CF_DIB.0.into(), MAX_IMAGE_BYTES).map(Raw::Dib)
}

/// Decoding happens after the clipboard is closed, so other programs do not wait for it.
fn record(nook: &Nook, raw: Raw) -> Option<()> {
    let at = super::now_ms();
    let (content, label, thumb) = match raw {
        Raw::Text(text) => (Content::Text(text.clone()), text, None),
        Raw::Dib(dib) => {
            let picture = Picture::from_dib(&dib)?;
            let label = format!("{} x {}", picture.width, picture.height);
            let thumb = picture.shrink(THUMB_PX).to_png()?;
            (Content::Image(picture.to_png()?), label, Some(data_url("image/png", &thumb)))
        }
    };
    lock(&nook.tools.clips).add(content, label, thumb, at);
    Some(())
}

#[derive(Default)]
pub struct Watcher {
    /// None while switched off. What was copied before switching on stays private.
    seen: Option<u32>,
}

impl Watcher {
    pub fn step(&mut self, app: &AppHandle, nook: &Nook) {
        if !nook.store.settings().clipboard || nook.store.is_first_run() {
            self.seen = None;
            if lock(&nook.tools.clips).clear() {
                emit(app, "clips", Vec::<Clip>::new());
            }
            return;
        }
        // SAFETY: no preconditions.
        let now = unsafe { GetClipboardSequenceNumber() };
        if self.seen.replace(now).is_none_or(|seen| seen == now) {
            return;
        }
        if read().and_then(|raw| record(nook, raw)).is_some() {
            let list = lock(&nook.tools.clips).list();
            emit(app, "clips", list);
        }
    }
}

#[tauri::command]
pub async fn clips_get(app: AppHandle) -> Reply<Vec<Clip>> {
    run(app, |_, nook| lock(&nook.tools.clips).list()).await
}

#[tauri::command]
pub async fn clip_use(app: AppHandle, id: u32) -> Reply<()> {
    run(app, move |app, nook| {
        let Some(content) = lock(&nook.tools.clips).content(id) else { return };
        let (format, bytes) = match content {
            Content::Text(text) => {
                (CF_UNICODETEXT.0, text.encode_utf16().chain([0]).flat_map(u16::to_le_bytes).collect::<Vec<u8>>())
            }
            Content::Image(png) => match Picture::from_png(&png) {
                Some(picture) => (CF_DIB.0, picture.to_dib()),
                None => return,
            },
        };
        // Emptying the clipboard needs a window to become its owner.
        let owner = app.get_webview_window("main").and_then(|w| w.hwnd().ok());
        let Some(open) = Open::new(owner) else { return };
        // SAFETY: the clipboard is open with our window as owner.
        unsafe { EmptyClipboard() }.and_then(|()| open.put(format.into(), &bytes)).or_warn("use clip");
    })
    .await
}

#[tauri::command]
pub async fn clips_clear(app: AppHandle) -> Reply<()> {
    run(app, |app, nook| {
        lock(&nook.tools.clips).clear();
        emit(app, "clips", Vec::<Clip>::new());
    })
    .await
}
