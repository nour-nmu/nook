//! App identity, naming and the pinned + running list.
use serde::Serialize;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct App {
    pub path: String,
    pub name: String,
    pub icon: Option<String>,
    pub running: bool,
    pub active: bool,
}

/// What the window filter needs to know about a top-level window.
#[derive(Clone, Copy, Debug, Default)]
pub struct WindowFacts {
    pub visible: bool,
    pub cloaked: bool,
    pub tool: bool,
    pub owned: bool,
    /// WS_EX_APPWINDOW: the window asks to be on the taskbar even when owned.
    pub app_window: bool,
    pub titled: bool,
}

/// The same choice the taskbar makes.
pub fn is_app_window(w: WindowFacts) -> bool {
    w.visible && !w.cloaked && w.titled && !w.tool && (!w.owned || w.app_window)
}

pub fn file_name(path: &str) -> &str {
    path.rsplit(['\\', '/']).next().unwrap_or(path)
}

pub fn file_stem(path: &str) -> &str {
    let name = file_name(path);
    name.rsplit_once('.').map_or(name, |(stem, _)| stem)
}

/// The executable's own description, or its file name.
pub fn display_name(path: &str, description: Option<&str>) -> String {
    match description.map(str::trim) {
        Some(d) if !d.is_empty() => d.to_owned(),
        _ => file_stem(path).to_owned(),
    }
}

/// Folder of a Store package: `Name_1.2.3.0_x64__publisher`, from `...\WindowsApps\<folder>\...`.
pub fn package_folder(path: &str) -> Option<&str> {
    let mut parts = path.split('\\');
    parts.by_ref().find(|p| p.eq_ignore_ascii_case("WindowsApps"))?;
    parts.next().filter(|p| p.split('_').count() == 5)
}

/// `Name_publisher`, which stays the same across updates.
pub fn package_family(folder: &str) -> Option<String> {
    Some(format!("{}_{}", folder.split('_').next()?, folder.rsplit('_').next()?))
}

/// Folder of a self-updating app install: `app-1.2.3`.
pub fn is_versioned_folder(name: &str) -> bool {
    name.get(..4).is_some_and(|p| p.eq_ignore_ascii_case("app-")) && name[4..].starts_with(|c: char| c.is_ascii_digit())
}

/// Numbers in a versioned folder name, so `app-1.0.10` sorts after `app-1.0.9`.
pub fn folder_version(name: &str) -> Vec<u64> {
    name.split(|c: char| !c.is_ascii_digit()).filter_map(|n| n.parse().ok()).collect()
}

/// Identity of an executable: case-insensitive, and stable when a Store or self-updating app moves to a new version folder.
pub fn app_key(path: &str) -> String {
    let path = path.replace('/', "\\");
    let package = package_folder(&path);
    let parts: Vec<String> = path
        .split('\\')
        .map(|part| match package {
            Some(p) if p == part => package_family(p).unwrap_or_else(|| part.to_owned()).to_lowercase(),
            _ if is_versioned_folder(part) => "app-*".to_owned(),
            _ => part.to_lowercase(),
        })
        .collect();
    parts.join("\\")
}

/// Only local executables and shortcuts are ever opened.
pub fn is_launchable(path: &str) -> bool {
    let b = path.as_bytes();
    let absolute = b.len() > 3 && b[0].is_ascii_alphabetic() && b[1] == b':' && b[2] == b'\\';
    let ext = path.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase());
    absolute && !path.contains('"') && matches!(ext.as_deref(), Some("exe" | "lnk"))
}

/// Application id inside an AppxManifest.xml for the given executable, else the first one.
pub fn manifest_app_id(xml: &str, exe: &str) -> Option<String> {
    let attr = |tag: &str, name: &str| -> Option<String> {
        let start = tag.find(&format!(" {name}=\""))? + name.len() + 3;
        tag[start..].split('"').next().map(String::from)
    };
    let flat = xml.replace(['\n', '\r', '\t'], " ");
    let apps: Vec<&str> = flat.split("<Application ").skip(1).filter_map(|t| t.split('>').next()).collect();
    let tag = |t: &&str| format!(" {t}");
    apps.iter()
        .map(tag)
        .find(|t| attr(t, "Executable").is_some_and(|e| file_name(&e).eq_ignore_ascii_case(file_name(exe))))
        .or_else(|| apps.first().map(tag))
        .and_then(|t| attr(&t, "Id"))
}

/// A pinned path together with the identity it resolves to (a shortcut resolves to its target).
pub struct Pinned {
    pub path: String,
    pub key: String,
}

/// Pinned apps in their order, then other running apps in theirs. One entry per identity.
/// `describe` supplies name and icon for a path.
pub fn build_list(
    pinned: &[Pinned],
    running: &[String],
    active_key: Option<&str>,
    mut describe: impl FnMut(&str) -> (String, Option<String>),
) -> Vec<App> {
    let running_keys: Vec<String> = running.iter().map(|p| app_key(p)).collect();
    let mut seen: Vec<&str> = Vec::new();
    let mut list = Vec::new();
    let candidates = pinned.iter().map(|p| (&p.path, &p.key)).chain(running.iter().zip(&running_keys));
    for (path, key) in candidates {
        if seen.contains(&key.as_str()) {
            continue;
        }
        seen.push(key);
        let (name, icon) = describe(path);
        let running = running_keys.contains(key);
        list.push(App { path: path.clone(), name, icon, running, active: running && active_key == Some(key) });
    }
    list
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn window_filter() {
        let base = WindowFacts { visible: true, titled: true, ..Default::default() };
        assert!(is_app_window(base));
        assert!(!is_app_window(WindowFacts { cloaked: true, ..base }));
        assert!(!is_app_window(WindowFacts { tool: true, app_window: true, ..base }));
        assert!(!is_app_window(WindowFacts { owned: true, ..base }));
        assert!(is_app_window(WindowFacts { owned: true, app_window: true, ..base }));
        assert!(!is_app_window(WindowFacts { titled: false, ..base }));
    }

    #[test]
    fn names() {
        assert_eq!(display_name(r"C:\x\my.app.exe", None), "my.app");
        assert_eq!(display_name(r"C:\x\a.exe", Some("  ")), "a");
        assert_eq!(display_name(r"C:\x\a.exe", Some("Alpha ")), "Alpha");
    }

    #[test]
    fn identity_survives_updates() {
        let a = r"C:\Program Files\WindowsApps\Spotify.Music_1.2.3.0_x64__zpdnekdrzrea0\Spotify.exe";
        let b = r"c:\program files\windowsapps\Spotify.Music_1.9.0.0_x64__zpdnekdrzrea0\spotify.exe";
        assert_eq!(app_key(a), app_key(b));
        assert_eq!(app_key(r"C:\D\app-1.0.9\D.exe"), app_key(r"C:\D\app-1.0.10\D.exe"));
        assert_ne!(app_key(r"C:\D\app-data\D.exe"), app_key(r"C:\D\app-1\D.exe"));
        assert_eq!(package_family(package_folder(a).unwrap()).unwrap(), "Spotify.Music_zpdnekdrzrea0");
        assert_eq!(package_folder(r"C:\Users\me\AppData\Local\Microsoft\WindowsApps\wt.exe"), None);
        assert!(!is_versioned_folder("éapp"));
        assert!(folder_version("app-1.0.10") > folder_version("app-1.0.9"));
    }

    #[test]
    fn launchable_paths() {
        assert!(is_launchable(r"C:\a\b.EXE") && is_launchable(r"D:\Start\x.lnk"));
        for bad in [r"\\host\share\a.exe", "a.exe", r"C:\a.bat", "https://x/a.exe", r#"C:\a" b.exe"#, ""] {
            assert!(!is_launchable(bad), "{bad}");
        }
    }

    #[test]
    fn manifest_ids() {
        let xml = "<Applications><Application Id=\"App\" Executable=\"a\\One.exe\">x</Application>\n<Application\n  Executable=\"Two.exe\" Id=\"Second\"/></Applications>";
        assert_eq!(manifest_app_id(xml, r"C:\p\one.exe").as_deref(), Some("App"));
        assert_eq!(manifest_app_id(xml, "TWO.exe").as_deref(), Some("Second"));
        assert_eq!(manifest_app_id(xml, "other.exe").as_deref(), Some("App"));
        assert_eq!(manifest_app_id("<Package/>", "x"), None);
    }

    #[test]
    fn list_is_pinned_then_running_without_duplicates() {
        let pin = |path: &str, target: &str| Pinned { path: path.into(), key: app_key(target) };
        let pinned = [pin(r"C:\b.lnk", r"C:\b.exe"), pin(r"C:\z.exe", r"C:\z.exe")];
        let running = [r"C:\a.exe", r"C:\B.exe", r"C:\A.EXE"].map(String::from);
        let list = build_list(&pinned, &running, Some(&app_key(r"C:\b.exe")), |p| (file_stem(p).into(), None));
        let flat: Vec<_> = list.iter().map(|a| (a.path.as_str(), a.running, a.active)).collect();
        assert_eq!(flat, [(r"C:\b.lnk", true, true), (r"C:\z.exe", false, false), (r"C:\a.exe", true, false)]);
    }
}
