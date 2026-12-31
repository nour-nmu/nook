//! Finding and deleting leftover files. This is the only code in Nook that deletes anything of the user's.
//!
//! Rules: stay inside one fixed root, checked on canonical paths; never follow a link or junction; only touch files
//! that were neither changed nor created for 24 hours; skip whatever is in use.
use std::fs::{self, Metadata};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use serde::Serialize;

const MIN_AGE: Duration = Duration::from_secs(24 * 60 * 60);
const MAX_DEPTH: usize = 64;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Junk {
    pub id: String,
    pub name: String,
    pub bytes: u64,
}

/// Which files directly inside a root count.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Pick {
    /// Everything, folders included.
    All,
    /// `<prefix>*<suffix>` files of the root itself, nothing deeper.
    Files(&'static str, &'static str),
    /// One user's recycle bin folder: `$R…` items whose `$I…` record says they were binned long enough ago.
    Bin,
}

#[derive(Clone, Copy, PartialEq)]
enum Mode {
    Measure,
    Delete,
}

/// True for symbolic links, junctions and every other kind of reparse point.
fn is_link(meta: &Metadata) -> bool {
    #[cfg(windows)]
    {
        const REPARSE_POINT: u32 = 0x400;
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & REPARSE_POINT != 0 {
            return true;
        }
    }
    meta.file_type().is_symlink()
}

/// Neither changed nor created in the last 24 hours. Unknown or future times count as recent: a file unpacked today
/// can carry an old date, and a wrong clock is no reason to delete.
fn is_old(meta: &Metadata, now: SystemTime) -> bool {
    let old = |t: SystemTime| now.duration_since(t).is_ok_and(|age| age >= MIN_AGE);
    meta.modified().is_ok_and(old) && meta.created().map_or(true, old)
}

/// A checked root. Everything deleted is proven to be below it.
struct Root {
    canonical: PathBuf,
    now: SystemTime,
    mode: Mode,
}

impl Root {
    /// Refuses a root that is missing, a link, or a whole drive.
    fn open(path: &Path, now: SystemTime, mode: Mode) -> Option<Self> {
        let meta = fs::symlink_metadata(path).ok()?;
        if !meta.is_dir() || is_link(&meta) {
            return None;
        }
        let canonical = path.canonicalize().ok()?;
        canonical.parent()?;
        Some(Root { canonical, now, mode })
    }

    /// Whether the folder really is the root or below it once every link on the way is resolved.
    fn contains(&self, dir: &Path) -> bool {
        dir.canonicalize().is_ok_and(|d| d.starts_with(&self.canonical))
    }

    /// Size of the file if it is eligible, and in `Delete` mode only if it is gone now.
    fn file(&self, path: &Path, meta: &Metadata) -> u64 {
        if !meta.is_file() || is_link(meta) || !is_old(meta, self.now) {
            return 0;
        }
        if self.mode == Mode::Delete {
            let inside = path.parent().is_some_and(|dir| self.contains(dir));
            if !inside || is_in_use(path) || fs::remove_file(path).is_err() {
                return 0;
            }
        }
        meta.len()
    }

    /// Everything eligible below `dir`. Folders that end up empty go too, if they were old themselves.
    fn folder(&self, dir: &Path, depth: usize) -> u64 {
        if depth > MAX_DEPTH || !self.contains(dir) {
            return 0;
        }
        let mut bytes = 0;
        for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
            let path = entry.path();
            let Ok(meta) = fs::symlink_metadata(&path) else { continue };
            if is_link(&meta) {
                continue;
            }
            if meta.is_dir() {
                bytes += self.folder(&path, depth + 1);
                if self.mode == Mode::Delete && is_old(&meta, self.now) && self.contains(&path) {
                    // Only succeeds on an empty folder.
                    let _ = fs::remove_dir(&path);
                }
            } else {
                bytes += self.file(&path, &meta);
            }
        }
        bytes
    }

    fn files(&self, dir: &Path, prefix: &str, suffix: &str) -> u64 {
        let mut bytes = 0;
        for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
            let name = entry.file_name().to_string_lossy().to_lowercase();
            // Explorer usually has these open, so do not promise what cannot be freed.
            if name.starts_with(prefix) && name.ends_with(suffix) && !is_in_use(&entry.path()) {
                if let Ok(meta) = fs::symlink_metadata(entry.path()) {
                    bytes += self.file(&entry.path(), &meta);
                }
            }
        }
        bytes
    }

    /// Windows stores each deleted item as `$R<id>` next to a record `$I<id>` written at the moment of deletion.
    fn bin(&self, dir: &Path) -> u64 {
        let mut bytes = 0;
        for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            let (Some(id), Ok(record)) = (name.strip_prefix("$I"), fs::symlink_metadata(entry.path())) else {
                continue;
            };
            if !record.is_file() || is_link(&record) || !is_old(&record, self.now) {
                continue;
            }
            let item = dir.join(format!("$R{id}"));
            bytes += self.binned(&item);
            if self.mode == Mode::Delete && fs::symlink_metadata(&item).is_err() {
                // The record goes last, so an item that could not be removed can still be restored.
                self.file(&entry.path(), &record);
            }
        }
        bytes
    }

    /// The record's date decides here, because a file keeps its own dates when it is binned.
    fn binned(&self, item: &Path) -> u64 {
        let Ok(meta) = fs::symlink_metadata(item) else { return 0 };
        if is_link(&meta) || !item.parent().is_some_and(|dir| self.contains(dir)) {
            return 0;
        }
        if meta.is_file() {
            let gone = self.mode == Mode::Measure || (!is_in_use(item) && fs::remove_file(item).is_ok());
            return if gone { meta.len() } else { 0 };
        }
        let mut bytes = 0;
        for entry in fs::read_dir(item).into_iter().flatten().flatten() {
            bytes += self.binned(&entry.path());
        }
        if self.mode == Mode::Delete {
            let _ = fs::remove_dir(item);
        }
        bytes
    }

    fn run(&self, pick: Pick) -> u64 {
        match pick {
            Pick::All => self.folder(&self.canonical, 0),
            Pick::Files(prefix, suffix) => self.files(&self.canonical, prefix, suffix),
            Pick::Bin => self.bin(&self.canonical),
        }
    }
}

/// Bytes that `clean` could free right now.
pub fn measure(root: &Path, pick: Pick, now: SystemTime) -> u64 {
    Root::open(root, now, Mode::Measure).map_or(0, |r| r.run(pick))
}

/// Deletes what is eligible and returns the bytes that are really gone.
pub fn clean(root: &Path, pick: Pick, now: SystemTime) -> u64 {
    Root::open(root, now, Mode::Delete).map_or(0, |r| r.run(pick))
}

/// Asks for exclusive access, which fails while any program has the file open.
#[cfg(windows)]
fn is_in_use(path: &Path) -> bool {
    use std::os::windows::fs::OpenOptionsExt;
    const OPEN_REPARSE_POINT: u32 = 0x0020_0000;
    fs::OpenOptions::new().read(true).share_mode(0).custom_flags(OPEN_REPARSE_POINT).open(path).is_err()
}

#[cfg(not(windows))]
fn is_in_use(_: &Path) -> bool {
    false
}

#[cfg(test)]
pub(crate) mod testing {
    use super::*;

    /// A folder below the system temp folder that removes itself.
    pub struct TempDir(PathBuf);

    impl TempDir {
        pub fn new(name: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("nook-test-{}-{name}", std::process::id()));
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(&dir).unwrap();
            TempDir(dir)
        }

        pub fn path(&self) -> &Path {
            &self.0
        }

        pub fn file(&self, name: &str, size: usize) {
            let path = self.0.join(name);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, vec![0; size]).unwrap();
        }

        pub fn exists(&self, name: &str) -> bool {
            fs::symlink_metadata(self.0.join(name)).is_ok()
        }

        pub fn link(&self, name: &str, target: &str) {
            #[cfg(unix)]
            std::os::unix::fs::symlink(self.0.join(target), self.0.join(name)).unwrap();
            #[cfg(windows)]
            let _ = std::os::windows::fs::symlink_dir(self.0.join(target), self.0.join(name));
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::testing::TempDir;
    use super::*;

    const HOUR: Duration = Duration::from_secs(3600);

    /// Files are written now, so "later" makes them old.
    fn later() -> SystemTime {
        SystemTime::now() + 25 * HOUR
    }

    fn age(t: &TempDir, name: &str, hours: u32) {
        let file = fs::File::options().write(true).open(t.path().join(name)).unwrap();
        file.set_modified(later() - hours * HOUR).unwrap();
    }

    #[test]
    fn young_files_stay() {
        let t = TempDir::new("young");
        t.file("a.tmp", 10);
        assert_eq!(clean(t.path(), Pick::All, SystemTime::now()), 0);
        assert_eq!(clean(t.path(), Pick::All, SystemTime::now() - HOUR), 0, "a clock in the past deletes nothing");
        assert!(t.exists("a.tmp"));
    }

    #[test]
    fn freshly_created_files_with_old_dates_stay() {
        let t = TempDir::new("unpacked");
        t.file("a.tmp", 10);
        let file = fs::File::options().write(true).open(t.path().join("a.tmp")).unwrap();
        file.set_modified(SystemTime::now() - 1000 * HOUR).unwrap();
        // Not every filesystem records creation times.
        if file.metadata().unwrap().created().is_ok() {
            assert_eq!(clean(t.path(), Pick::All, SystemTime::now()), 0);
            assert!(t.exists("a.tmp"));
        }
    }

    #[test]
    fn old_files_and_emptied_folders_go_but_the_root_stays() {
        let t = TempDir::new("old");
        t.file("root/a.tmp", 10);
        t.file("root/dir/b.tmp", 20);
        t.file("root/busy/new.tmp", 40);
        age(&t, "root/busy/new.tmp", 2);
        t.file("keep.txt", 5);
        let root = t.path().join("root");
        assert_eq!(measure(&root, Pick::All, later()), 30);
        assert!(t.exists("root/a.tmp"), "measuring deletes nothing");
        assert_eq!(clean(&root, Pick::All, later()), 30);
        assert!(!t.exists("root/a.tmp") && !t.exists("root/dir"));
        assert!(t.exists("root/busy/new.tmp") && t.exists("root") && t.exists("keep.txt"));
    }

    #[cfg(unix)]
    #[test]
    fn links_are_neither_followed_nor_removed() {
        let t = TempDir::new("links");
        t.file("outside/precious.txt", 100);
        t.file("root/a.tmp", 1);
        t.link("root/dir-link", "outside");
        t.link("root/file-link", "outside/precious.txt");
        t.link("root-link", "outside");
        assert_eq!(clean(&t.path().join("root"), Pick::All, later()), 1);
        assert_eq!(clean(&t.path().join("root-link"), Pick::All, later()), 0, "a root that is a link is refused");
        assert!(t.exists("outside/precious.txt") && t.exists("root/dir-link") && t.exists("root/file-link"));
    }

    #[cfg(unix)]
    #[test]
    fn containment_is_checked_on_resolved_paths() {
        let t = TempDir::new("contain");
        t.file("root/in/a", 1);
        t.file("root2/b", 1);
        t.link("root/out", "root2");
        let root = Root::open(&t.path().join("root"), later(), Mode::Delete).unwrap();
        assert!(root.contains(&t.path().join("root/in")) && root.contains(&t.path().join("root")));
        assert!(!root.contains(&t.path().join("root/out")), "through a link");
        assert!(!root.contains(&t.path().join("root/../root2")), "dot dot");
        assert!(!root.contains(&t.path().join("root2")), "shared name prefix");
        let meta = fs::symlink_metadata(t.path().join("root2/b")).unwrap();
        assert_eq!(root.file(&t.path().join("root/out/b"), &meta), 0);
        assert!(t.exists("root2/b"));
    }

    #[test]
    fn missing_roots_and_drives_are_refused() {
        assert!(Root::open(Path::new("/definitely/not/here"), later(), Mode::Delete).is_none());
        assert!(Root::open(Path::new("/"), later(), Mode::Delete).is_none());
    }

    #[test]
    fn name_filter_is_shallow() {
        let t = TempDir::new("thumbs");
        t.file("ThumbCache_96.db", 8);
        t.file("thumbcache_96.txt", 1);
        t.file("settings.db", 1);
        t.file("sub/thumbcache_1.db", 1);
        assert_eq!(clean(t.path(), Pick::Files("thumbcache_", ".db"), later()), 8);
        assert!(t.exists("settings.db") && t.exists("sub/thumbcache_1.db") && t.exists("thumbcache_96.txt"));
    }

    #[test]
    fn bin_uses_the_deletion_time() {
        let t = TempDir::new("bin");
        t.file("$IOLD.txt", 2);
        t.file("$ROLD.txt", 50);
        t.file("$IDIR", 2);
        t.file("$RDIR/x/y.txt", 30);
        t.file("$INEW.txt", 2);
        t.file("$RNEW.txt", 70);
        age(&t, "$INEW.txt", 1);
        t.file("desktop.ini", 3);
        assert_eq!(measure(t.path(), Pick::Bin, later()), 80);
        assert_eq!(clean(t.path(), Pick::Bin, later()), 80);
        for gone in ["$IOLD.txt", "$ROLD.txt", "$IDIR", "$RDIR"] {
            assert!(!t.exists(gone), "{gone}");
        }
        assert!(t.exists("$INEW.txt") && t.exists("$RNEW.txt") && t.exists("desktop.ini"));
    }
}
