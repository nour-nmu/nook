//! The UI state on disk: one JSON file, written atomically and debounced.
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use nook_core::state::{merge, Settings, State};

use crate::lock;
use crate::log::{warn, OrWarn};

const QUIET: Duration = Duration::from_millis(400);
const MAX_DELAY: Duration = Duration::from_secs(3);

struct Inner {
    path: PathBuf,
    state: Mutex<(Option<State>, Settings)>,
    dirty: AtomicBool,
    writing: Mutex<()>,
}

pub struct Store {
    inner: Arc<Inner>,
    wake: Mutex<Sender<()>>,
}

impl Store {
    pub fn open(path: PathBuf) -> Self {
        let state = load(&path);
        let settings = state.as_ref().map(Settings::read).unwrap_or_default();
        let inner = Arc::new(Inner {
            path,
            state: Mutex::new((state, settings)),
            dirty: AtomicBool::new(false),
            writing: Mutex::new(()),
        });
        let (wake, woken) = channel::<()>();
        let saver = inner.clone();
        std::thread::spawn(move || {
            while woken.recv().is_ok() {
                let deadline = Instant::now() + MAX_DELAY;
                while Instant::now() < deadline && woken.recv_timeout(QUIET).is_ok() {}
                saver.save();
            }
        });
        Store { inner, wake: Mutex::new(wake) }
    }

    pub fn get(&self) -> Option<State> {
        lock(&self.inner.state).0.clone()
    }

    pub fn is_first_run(&self) -> bool {
        lock(&self.inner.state).0.is_none()
    }

    pub fn settings(&self) -> Settings {
        lock(&self.inner.state).1.clone()
    }

    /// Merges the patch. `publish` runs under the lock so listeners see patches in order.
    pub fn patch(&self, patch: State, publish: impl FnOnce(&State)) {
        {
            let mut guard = lock(&self.inner.state);
            let (state, settings) = &mut *guard;
            let state = state.get_or_insert_with(State::new);
            merge(state, patch);
            *settings = Settings::read(state);
            publish(state);
        }
        self.inner.dirty.store(true, Ordering::Release);
        let _ = lock(&self.wake).send(());
    }

    pub fn flush(&self) {
        self.inner.save();
    }
}

impl Inner {
    fn save(&self) {
        let _writing = lock(&self.writing);
        if !self.dirty.swap(false, Ordering::AcqRel) {
            return;
        }
        let Some(json) = lock(&self.state).0.as_ref().and_then(|s| serde_json::to_vec(s).or_warn("encode state"))
        else {
            return;
        };
        if let Err(e) = write_atomic(&self.path, &json) {
            self.dirty.store(true, Ordering::Release);
            warn("save state", e);
        }
    }
}

/// Writes next to the target first, so a crash leaves either the old or the new file.
pub fn write_atomic(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let tmp = path.with_extension("tmp");
    let mut file = File::create(&tmp)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    drop(file);
    fs::rename(tmp, path)
}

/// A missing file is a first run. A damaged one is kept aside for the user and also counts as a first run.
fn load(path: &Path) -> Option<State> {
    let bytes = match fs::read(path) {
        Ok(b) => b,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return None,
        Err(e) => {
            warn("read state", e);
            return None;
        }
    };
    match serde_json::from_slice(&bytes) {
        Ok(state) => Some(state),
        Err(e) => {
            warn("damaged state file set aside", e);
            let _ = fs::rename(path, path.with_extension("damaged.json"));
            None
        }
    }
}
