//! Drives and what fills them.
use std::path::PathBuf;
use std::sync::atomic::Ordering;

use nook_core::usage::{scan, Usage};
use serde::Serialize;
use tauri::AppHandle;
use windows::core::HSTRING;
use windows::Win32::Storage::FileSystem::{
    GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives, GetVolumeInformationW,
};
use windows::Win32::System::WindowsProgramming::{DRIVE_FIXED, DRIVE_REMOVABLE};

use crate::commands::{run, Reply};

#[derive(Clone, Serialize)]
pub struct Drive {
    path: String,
    name: String,
    total: u64,
    free: u64,
}

fn drives_of(kinds: &[u32]) -> Vec<String> {
    // SAFETY: no preconditions. Bit 0 is A:, bit 1 is B: and so on.
    let mask = unsafe { GetLogicalDrives() };
    (0..26u8)
        .filter(|i| mask & (1 << i) != 0)
        .map(|i| format!("{}:\\", char::from(b'A' + i)))
        // SAFETY: a NUL terminated root path.
        .filter(|root| kinds.contains(&unsafe { GetDriveTypeW(&HSTRING::from(root.as_str())) }))
        .collect()
}

pub fn fixed_drives() -> Vec<PathBuf> {
    drives_of(&[DRIVE_FIXED]).into_iter().map(PathBuf::from).collect()
}

/// None for an empty card reader.
fn describe(path: String) -> Option<Drive> {
    let root = HSTRING::from(path.as_str());
    let (mut total, mut free) = (0, 0);
    let mut label = [0u16; 261];
    // SAFETY: the out pointers outlive the calls and the label slice carries its length.
    unsafe {
        GetDiskFreeSpaceExW(&root, Some(&mut free), Some(&mut total), None).ok()?;
        let _ = GetVolumeInformationW(&root, Some(&mut label), None, None, None, None);
    }
    let len = label.iter().position(|c| *c == 0).unwrap_or(0);
    (total > 0).then(|| Drive { name: String::from_utf16_lossy(&label[..len]), path, total, free })
}

#[tauri::command]
pub async fn drives_get(app: AppHandle) -> Reply<Vec<Drive>> {
    run(app, |_, _| drives_of(&[DRIVE_FIXED, DRIVE_REMOVABLE]).into_iter().filter_map(describe).collect()).await
}

#[tauri::command]
pub async fn usage_scan(app: AppHandle, path: String) -> Reply<Vec<Usage>> {
    run(app, move |_, nook| {
        let dir = PathBuf::from(path);
        let latest = &nook.tools.usage_scan;
        let mine = latest.fetch_add(1, Ordering::AcqRel) + 1;
        if !dir.is_absolute() {
            return Vec::new();
        }
        scan(&dir, &|| latest.load(Ordering::Acquire) != mine || nook.closing.load(Ordering::Acquire))
    })
    .await
}
