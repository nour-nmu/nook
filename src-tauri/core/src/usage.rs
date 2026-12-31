//! Folder sizes. Links and junctions are never followed, so nothing is counted twice or outside the folder.
use std::fs::{self, DirEntry, Metadata};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;

use serde::Serialize;

const LARGEST: usize = 40;
const THREADS: usize = 8;

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Usage {
    pub path: String,
    pub name: String,
    pub bytes: u64,
    pub is_folder: bool,
}

/// A OneDrive file that only exists online takes no space here.
fn bytes_on_disk(meta: &Metadata) -> u64 {
    #[cfg(windows)]
    {
        const RECALL_ON_DATA_ACCESS: u32 = 0x40_0000;
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & RECALL_ON_DATA_ACCESS != 0 {
            return 0;
        }
    }
    meta.len()
}

fn entries(dir: &Path) -> impl Iterator<Item = (DirEntry, Metadata)> {
    // DirEntry::metadata does not follow links and junctions: those are neither file nor folder here.
    fs::read_dir(dir).into_iter().flatten().flatten().filter_map(|e| e.metadata().ok().map(|m| (e, m)))
}

fn folder_bytes(dir: PathBuf, stop: &dyn Fn() -> bool) -> u64 {
    let mut bytes = 0;
    let mut pending = vec![dir];
    while let Some(dir) = pending.pop() {
        if stop() {
            break;
        }
        for (entry, meta) in entries(&dir) {
            if meta.is_file() {
                bytes += bytes_on_disk(&meta);
            } else if meta.is_dir() {
                pending.push(entry.path());
            }
        }
    }
    bytes
}

/// The largest children of `dir`. Returns early with what it has when `stop` says so.
pub fn scan(dir: &Path, stop: &(dyn Fn() -> bool + Sync)) -> Vec<Usage> {
    let children: Vec<(DirEntry, Metadata)> = entries(dir).filter(|(_, m)| m.is_file() || m.is_dir()).collect();
    let next = AtomicUsize::new(0);
    let found = Mutex::new(Vec::with_capacity(children.len()));
    std::thread::scope(|scope| {
        for _ in 0..THREADS.min(children.len()) {
            scope.spawn(|| {
                while let Some((entry, meta)) = children.get(next.fetch_add(1, Ordering::Relaxed)) {
                    let path = entry.path();
                    let usage = Usage {
                        path: path.to_string_lossy().into_owned(),
                        name: entry.file_name().to_string_lossy().into_owned(),
                        bytes: if meta.is_dir() { folder_bytes(path, stop) } else { bytes_on_disk(meta) },
                        is_folder: meta.is_dir(),
                    };
                    found.lock().unwrap_or_else(|e| e.into_inner()).push(usage);
                }
            });
        }
    });
    let mut found = found.into_inner().unwrap_or_else(|e| e.into_inner());
    found.sort_by(|a, b| b.bytes.cmp(&a.bytes).then_with(|| a.name.cmp(&b.name)));
    found.truncate(LARGEST);
    found
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::junk::testing::TempDir;

    #[test]
    fn sizes_are_recursive_sorted_and_ignore_links() {
        let t = TempDir::new("usage");
        t.file("small.txt", 10);
        t.file("big/a.bin", 1000);
        t.file("big/deep/b.bin", 500);
        t.link("loop", ".");
        let list = scan(t.path(), &|| false);
        let flat: Vec<_> = list.iter().map(|u| (u.name.as_str(), u.bytes, u.is_folder)).collect();
        assert_eq!(flat, [("big", 1500, true), ("small.txt", 10, false)]);
        assert!(scan(&t.path().join("missing"), &|| false).is_empty());
    }

    #[test]
    fn keeps_the_largest_forty() {
        let t = TempDir::new("usage-many");
        (1..=50).for_each(|i| t.file(&format!("f{i}"), i));
        let list = scan(t.path(), &|| false);
        assert_eq!((list.len(), list[0].bytes, list[39].bytes), (40, 50, 11));
    }
}
