//! File search over an in-memory index of the user's own folders.
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

pub const MAX_HITS: usize = 40;
const MAX_ITEMS: usize = 300_000;
const MAX_DEPTH: usize = 12;
/// Folders full of files nobody looks for by name.
const SKIP: [&str; 7] =
    ["node_modules", "appdata", "$recycle.bin", "__pycache__", "venv", "site-packages", "system volume information"];

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum FileKind {
    App,
    File,
    Folder,
    Picture,
    Video,
    Music,
    Document,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Hit {
    pub path: String,
    pub name: String,
    pub folder: String,
    pub kind: FileKind,
    pub icon: Option<String>,
}

pub fn kind_of(name: &str, is_folder: bool) -> FileKind {
    if is_folder {
        return FileKind::Folder;
    }
    let ext = name.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase()).unwrap_or_default();
    match ext.as_str() {
        "exe" | "lnk" | "msi" | "appref-ms" => FileKind::App,
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "svg" | "heic" | "avif" | "tif" | "tiff" | "ico" | "raw"
        | "psd" => FileKind::Picture,
        "mp4" | "mkv" | "mov" | "avi" | "webm" | "wmv" | "m4v" | "flv" | "mpg" | "mpeg" => FileKind::Video,
        "mp3" | "flac" | "wav" | "m4a" | "aac" | "ogg" | "opus" | "wma" | "aiff" => FileKind::Music,
        "pdf" | "doc" | "docx" | "xls" | "xlsx" | "ppt" | "pptx" | "txt" | "md" | "rtf" | "odt" | "ods" | "odp"
        | "csv" | "epub" | "pages" | "numbers" | "key" => FileKind::Document,
        _ => FileKind::File,
    }
}

/// One searchable thing. `name` is what the user sees.
#[derive(Clone, Debug, PartialEq)]
pub struct Item {
    pub path: String,
    pub name: String,
    pub kind: FileKind,
    folded: String,
}

impl Item {
    pub fn new(path: String, name: String, kind: FileKind) -> Self {
        Item { folded: name.to_lowercase(), path, name, kind }
    }

    pub fn folder(&self) -> &str {
        self.path.rsplit_once(['\\', '/']).map_or("", |(folder, _)| folder)
    }

    pub fn hit(&self, icon: Option<String>) -> Hit {
        Hit {
            path: self.path.clone(),
            name: self.name.clone(),
            folder: self.folder().to_owned(),
            kind: self.kind,
            icon,
        }
    }
}

/// Lower is better. None unless every word is in the name.
fn score(name: &str, query: &str, words: &[&str]) -> Option<u8> {
    if !words.iter().all(|w| name.contains(w)) {
        return None;
    }
    let starts_word = |w: &str| {
        name.match_indices(w).any(|(at, _)| name[..at].chars().next_back().is_none_or(|c| !c.is_alphanumeric()))
    };
    let stem = name.rsplit_once('.').map_or(name, |(s, _)| s);
    Some(match () {
        () if name == query || stem == query => 0,
        () if name.starts_with(query) => 1,
        () if words.iter().all(|w| starts_word(w)) => 2,
        () => 3,
    })
}

/// Best matches, apps before files. Within a rank, shorter names are closer to what was typed.
pub fn find<'a>(apps: &'a [Item], files: &'a [Item], query: &str, kind: Option<FileKind>) -> Vec<&'a Item> {
    let query = query.trim().to_lowercase();
    let words: Vec<&str> = query.split_whitespace().collect();
    if words.is_empty() {
        return Vec::new();
    }
    let best = |items: &'a [Item]| {
        let mut found: Vec<_> = items
            .iter()
            .filter(|i| kind.is_none_or(|k| k == i.kind))
            .filter_map(|i| score(&i.folded, &query, &words).map(|s| (s, i.folded.len(), &i.folded, i)))
            .collect();
        found.sort_unstable_by(|a, b| (a.0, a.1, a.2, &a.3.path).cmp(&(b.0, b.1, b.2, &b.3.path)));
        found.into_iter().map(|f| f.3)
    };
    best(apps).chain(best(files)).take(MAX_HITS).collect()
}

/// Lists everything below the roots, breadth first so that a cap drops the deepest files. Hidden and dot items,
/// links and developer clutter are left out.
pub fn index(roots: &[PathBuf]) -> Vec<Item> {
    let mut items = Vec::new();
    let mut level: Vec<PathBuf> = roots.to_vec();
    for _ in 0..MAX_DEPTH {
        let mut next = Vec::new();
        for dir in &level {
            for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
                if items.len() >= MAX_ITEMS {
                    return items;
                }
                let Ok(meta) = entry.metadata() else { continue };
                let name = entry.file_name().to_string_lossy().into_owned();
                let is_folder = meta.is_dir();
                if name.starts_with(['.', '~']) || is_hidden(&meta) || meta.is_symlink() {
                    continue;
                }
                if is_folder && SKIP.contains(&name.to_lowercase().as_str()) {
                    continue;
                }
                let path = entry.path();
                items.push(Item::new(path.to_string_lossy().into_owned(), name.clone(), kind_of(&name, is_folder)));
                if is_folder && !roots.contains(&path) {
                    next.push(path);
                }
            }
        }
        level = next;
    }
    items
}

#[cfg(windows)]
fn is_hidden(meta: &fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    const HIDDEN_OR_SYSTEM: u32 = 0x2 | 0x4;
    meta.file_attributes() & HIDDEN_OR_SYSTEM != 0
}

#[cfg(not(windows))]
fn is_hidden(_: &fs::Metadata) -> bool {
    false
}

/// Shortcuts of the Start menu folders, without the uninstallers and web links that clutter them.
pub fn start_menu(roots: &[PathBuf]) -> Vec<Item> {
    let mut apps: Vec<Item> = index(roots)
        .into_iter()
        .filter(|i| i.folded.ends_with(".lnk") && !i.folded.contains("uninstall"))
        .map(|i| Item::new(i.path, i.name[..i.name.len() - 4].to_owned(), FileKind::App))
        .collect();
    dedupe_by_name(&mut apps);
    apps
}

/// Keeps the first item of each name.
pub fn dedupe_by_name(items: &mut Vec<Item>) {
    let mut seen = std::collections::HashSet::new();
    items.retain(|i| seen.insert(i.folded.clone()));
}

/// Existing file or folder as an index item.
pub fn item_for(path: &Path) -> Option<Item> {
    let meta = path.metadata().ok()?;
    let name = path.file_name().map_or_else(|| path.to_string_lossy(), |n| n.to_string_lossy()).into_owned();
    let kind = kind_of(&name, meta.is_dir());
    Some(Item::new(path.to_string_lossy().into_owned(), name, kind))
}

/// Icons of apps differ per file; every other type shares one, so it is looked up once.
pub fn icon_key(item: &Item) -> String {
    match item.kind {
        FileKind::App => item.path.clone(),
        FileKind::Folder => "/".into(),
        _ => item.folded.rsplit_once('.').map(|(_, ext)| format!(".{ext}")).unwrap_or_default(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::junk::testing::TempDir;

    fn items(names: &[&str]) -> Vec<Item> {
        names.iter().map(|n| Item::new(format!(r"C:\d\{n}"), n.to_string(), kind_of(n, !n.contains('.')))).collect()
    }

    fn names(found: Vec<&Item>) -> Vec<&str> {
        found.into_iter().map(|i| i.name.as_str()).collect()
    }

    #[test]
    fn all_words_must_match_in_any_order_and_case() {
        let files = items(&["Holiday Plan 2024.docx", "holiday.png", "plan.txt"]);
        assert_eq!(names(find(&[], &files, "PLAN holi", None)), ["Holiday Plan 2024.docx"]);
        assert!(find(&[], &files, "holiday beach", None).is_empty());
        assert!(find(&[], &files, "   ", None).is_empty());
    }

    #[test]
    fn ranking() {
        let files = items(&["explanation.txt", "my plan.txt", "planning notes.txt", "plan.pdf", "planet.txt"]);
        assert_eq!(
            names(find(&[], &files, "plan", None)),
            ["plan.pdf", "planet.txt", "planning notes.txt", "my plan.txt", "explanation.txt"]
        );
    }

    #[test]
    fn apps_first_kinds_and_cap() {
        let apps = vec![Item::new("s".into(), "Photo Editor".into(), FileKind::App)];
        let files = items(&["editor.png", "editor.mp4"]);
        assert_eq!(names(find(&apps, &files, "editor", None)), ["Photo Editor", "editor.mp4", "editor.png"]);
        assert_eq!(names(find(&apps, &files, "editor", Some(FileKind::Picture))), ["editor.png"]);
        let many: Vec<Item> = (0..99).map(|i| Item::new(i.to_string(), format!("n{i}"), FileKind::File)).collect();
        assert_eq!(find(&[], &many, "n", None).len(), MAX_HITS);
    }

    #[test]
    fn kinds_and_folders() {
        assert_eq!(kind_of("A.JPG", false), FileKind::Picture);
        assert_eq!(kind_of("A.JPG", true), FileKind::Folder);
        assert_eq!(kind_of("noext", false), FileKind::File);
        let item = &items(&["a.txt"])[0];
        assert_eq!((item.folder(), icon_key(item).as_str()), (r"C:\d", ".txt"));
        assert_eq!(serde_json::to_value(item.hit(None)).unwrap()["kind"], "document");
    }

    #[test]
    fn index_skips_clutter() {
        let t = TempDir::new("index");
        for f in ["Docs/a.txt", "Docs/Deep/b.txt", "node_modules/x.js", ".git/config", "~lock.docx"] {
            t.file(f, 1);
        }
        t.link("loop", ".");
        let mut found: Vec<String> = index(&[t.path().to_owned()]).into_iter().map(|i| i.name).collect();
        found.sort();
        assert_eq!(found, ["Deep", "Docs", "a.txt", "b.txt"]);
        assert_eq!(item_for(&t.path().join("Docs")).unwrap().kind, FileKind::Folder);
        assert_eq!(item_for(&t.path().join("nope")), None);
    }

    #[test]
    fn start_menu_shortcuts() {
        let t = TempDir::new("start");
        for f in ["Paint.lnk", "Tools/Paint.lnk", "Tools/Uninstall Paint.lnk", "Tools/site.url", "Éditeur.lnk"] {
            t.file(f, 1);
        }
        let mut apps: Vec<String> = start_menu(&[t.path().to_owned()]).into_iter().map(|i| i.name).collect();
        apps.sort();
        assert_eq!(apps, ["Paint", "Éditeur"]);
    }
}
