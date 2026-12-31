//! A small local log file. Release builds have no console, so this is where degraded features are explained.
use std::fmt::Display;
use std::fs::{File, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_BYTES: u64 = 256 * 1024;

struct Log {
    file: File,
    last: String,
}

static LOG: Mutex<Option<Log>> = Mutex::new(None);

pub fn init(path: &Path) {
    let fresh = std::fs::metadata(path).is_ok_and(|m| m.len() > MAX_BYTES);
    let file = OpenOptions::new().create(true).write(true).append(!fresh).truncate(fresh).open(path);
    *crate::lock(&LOG) = file.ok().map(|file| Log { file, last: String::new() });
}

/// Repeats of the same message are dropped, because watchers retry.
pub fn warn(what: &str, why: impl Display) {
    let line = format!("{what}: {why}");
    // The panic hook logs too, so never wait here.
    let Ok(mut guard) = LOG.try_lock() else { return };
    let Some(log) = guard.as_mut().filter(|l| l.last != line) else { return };
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs());
    let _ = writeln!(log.file, "{secs} {line}");
    log.last = line;
}

/// Logs the error and carries on without the value.
pub trait OrWarn<T> {
    fn or_warn(self, what: &str) -> Option<T>;
}

impl<T, E: Display> OrWarn<T> for Result<T, E> {
    fn or_warn(self, what: &str) -> Option<T> {
        self.map_err(|e| warn(what, e)).ok()
    }
}
