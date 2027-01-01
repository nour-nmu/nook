//! The things Nook changes outside its own windows (taskbar, cursors, screen warmth) and the promise to undo them.
//! A marker file names whatever is changed right now, so the next start can repair what a crash left behind.
use std::fs;
use std::path::PathBuf;
use std::sync::{Mutex, TryLockError};

use super::{cursor, gamma, taskbar};
use crate::lock;
use crate::log::OrWarn;

#[derive(Clone, Copy, PartialEq)]
enum Change {
    Taskbar,
    Cursor,
    Warmth,
}

const CHANGES: [(Change, &str); 3] =
    [(Change::Taskbar, "taskbar"), (Change::Cursor, "cursor"), (Change::Warmth, "warmth")];

struct Guard {
    marker: Option<PathBuf>,
    changed: Vec<Change>,
    closing: bool,
}

static GUARD: Mutex<Guard> = Mutex::new(Guard { marker: None, changed: Vec::new(), closing: false });

impl Guard {
    fn write_marker(&self) -> bool {
        let Some(marker) = &self.marker else { return false };
        if self.changed.is_empty() {
            return !marker.exists() || fs::remove_file(marker).or_warn("remove restore marker").is_some();
        }
        let names: Vec<&str> = CHANGES.iter().filter(|(c, _)| self.changed.contains(c)).map(|(_, n)| *n).collect();
        fs::write(marker, names.join("\n")).or_warn("write restore marker").is_some()
    }

    /// Recorded before the change is made. Without a marker nothing gets changed.
    fn begin(&mut self, change: Change) -> bool {
        if self.closing {
            return false;
        }
        if self.changed.contains(&change) {
            return true;
        }
        self.changed.push(change);
        let recorded = self.write_marker();
        if !recorded {
            self.changed.retain(|c| *c != change);
        }
        recorded
    }

    fn undo(&mut self, change: Change) {
        if !self.changed.contains(&change) {
            return;
        }
        match change {
            Change::Taskbar => taskbar::show(true),
            Change::Cursor => cursor::restore(),
            Change::Warmth => gamma::restore(),
        }
        self.changed.retain(|c| *c != change);
        self.write_marker();
    }

    fn restore(&mut self) {
        CHANGES.iter().for_each(|(change, _)| self.undo(*change));
    }
}

/// Repairs what a crashed run left behind and arms the panic hook.
pub fn init(marker: PathBuf) {
    {
        let mut guard = lock(&GUARD);
        let left = fs::read_to_string(&marker).unwrap_or_default();
        guard.changed = CHANGES.iter().filter(|(_, n)| left.lines().any(|l| l == *n)).map(|(c, _)| *c).collect();
        guard.marker = Some(marker);
        guard.restore();
        guard.write_marker();
    }
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        crate::log::warn("panic", info);
        // If the panicking thread holds the lock, the marker still repairs things at the next start.
        match GUARD.try_lock() {
            Ok(mut g) => g.restore(),
            Err(TryLockError::Poisoned(e)) => e.into_inner().restore(),
            Err(TryLockError::WouldBlock) => {}
        }
        default_hook(info);
    }));
}

/// Called repeatedly while the taskbar should stay hidden, because Explorer brings it back.
pub fn hide_taskbar(hide: bool) {
    let mut guard = lock(&GUARD);
    if !hide {
        guard.undo(Change::Taskbar);
    } else if guard.begin(Change::Taskbar) {
        taskbar::show(false);
    }
}

/// None gives the user's own cursor back.
pub fn set_cursor(cursor: Option<cursor::Loaded>) {
    let mut guard = lock(&GUARD);
    match cursor {
        None => guard.undo(Change::Cursor),
        Some(cursor) if guard.begin(Change::Cursor) => {
            if cursor.apply().or_warn("own cursor").is_none() {
                guard.undo(Change::Cursor);
            }
        }
        Some(_) => {}
    }
}

/// Called again now and then, because Windows resets the ramps on sleep and resolution changes.
pub fn set_warmth(warmth: f64) {
    let mut guard = lock(&GUARD);
    if warmth <= 0.0 {
        guard.undo(Change::Warmth);
    } else if guard.begin(Change::Warmth) && !gamma::apply(warmth) {
        crate::log::warn("night light", "this display does not support it");
    }
}

/// Final restore on quit. Later requests to change anything are ignored.
pub fn close() {
    let mut guard = lock(&GUARD);
    guard.closing = true;
    guard.restore();
}
