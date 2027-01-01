//! The features of docs/TOOLS.md, one module each with its own commands.
pub mod call;
pub mod cleaner;
pub mod clipboard;
pub mod disks;
pub mod docs;
pub mod download;
pub mod messages;
pub mod own;
pub mod panel;
pub mod power;
pub mod programs;
pub mod search;
pub mod shortcuts;
pub mod siteguard;
pub mod turbo;
pub mod update;

use std::path::PathBuf;
use std::sync::atomic::AtomicUsize;
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use nook_core::calls::Ring;
use nook_core::clips::Clips;
use nook_core::stats::CpuMeter;
use nook_core::ytdlp::Download;
use tauri::AppHandle;

use crate::nook::every;

/// What the tools remember between calls.
pub struct Tools {
    pub data_dir: PathBuf,
    pub clips: Mutex<Clips>,
    pub call: Mutex<Option<call::Call>>,
    pub ring: Mutex<Option<Ring>>,
    pub downloads: Mutex<Vec<Download>>,
    pub index: search::Index,
    pub panel: panel::Wanted,
    /// Counts usage scans, so that starting one stops the previous.
    pub usage_scan: AtomicUsize,
    pub docs: Mutex<()>,
    pub cleaning: Mutex<()>,
    pub cpu: Mutex<CpuMeter>,
    pub updater: Mutex<update::Updater>,
}

impl Tools {
    pub fn new(data_dir: PathBuf) -> Self {
        Tools {
            data_dir,
            clips: Mutex::default(),
            call: Mutex::default(),
            ring: Mutex::default(),
            downloads: Mutex::default(),
            index: search::Index::default(),
            panel: panel::Wanted::default(),
            usage_scan: AtomicUsize::new(0),
            docs: Mutex::default(),
            cleaning: Mutex::default(),
            cpu: Mutex::default(),
            updater: Mutex::new(update::Updater::new()),
        }
    }

    /// `%APPDATA%`, where Nook has its own folder.
    pub fn roaming(&self) -> PathBuf {
        self.data_dir.parent().map(PathBuf::from).unwrap_or_default()
    }

    pub fn update_dir(&self) -> PathBuf {
        self.data_dir.join("update")
    }

    /// The user's own wallpapers and cursors. The only folder the asset protocol serves.
    pub fn media_dir(&self) -> PathBuf {
        self.data_dir.join("media")
    }
}

pub fn start(app: &AppHandle) {
    if crate::nook::of(app).store.settings().search {
        search::refresh(app);
    }
    let mut clipboard = clipboard::Watcher::default();
    every(app, Duration::from_millis(300), move |app, nook| clipboard.step(app, nook));
    let mut shortcuts = shortcuts::Shortcuts::default();
    every(app, Duration::ZERO, move |app, nook| shortcuts.step(app, nook));
    let mut siteguard = siteguard::Watcher::default();
    every(app, Duration::from_millis(500), move |app, nook| siteguard.step(app, nook));
    let mut calls = call::Watcher::default();
    every(app, Duration::from_secs(1), move |app, nook| calls.step(app, nook));
    let mut updates = update::Watcher::default();
    every(app, Duration::from_secs(5), move |app, nook| updates.step(app, nook));
    let mut messages = messages::Watcher::default();
    every(app, Duration::from_secs(1), move |app, nook| messages.step(app, nook));
}

pub fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64)
}
