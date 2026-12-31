//! Entries of the Uninstall registry keys.
use serde::Serialize;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Installed {
    pub id: String,
    pub name: String,
    pub publisher: String,
    pub bytes: u64,
}

/// The values Nook reads from one key.
#[derive(Clone, Debug, Default)]
pub struct Entry {
    pub name: Option<String>,
    pub publisher: Option<String>,
    /// EstimatedSize, in KiB.
    pub size_kib: Option<u32>,
    pub uninstall: Option<String>,
    pub system_component: bool,
    /// Set for updates that belong to another entry.
    pub parent: Option<String>,
}

impl Entry {
    /// None for what the Windows settings page would not list either.
    pub fn into_installed(self, id: String) -> Option<Installed> {
        let text = |s: Option<String>| s.map(|s| s.trim().to_owned()).filter(|s| !s.is_empty());
        if self.system_component || text(self.parent).is_some() {
            return None;
        }
        text(self.uninstall)?;
        Some(Installed {
            id,
            name: text(self.name)?,
            publisher: text(self.publisher).unwrap_or_default(),
            bytes: u64::from(self.size_kib.unwrap_or(0)) * 1024,
        })
    }
}

/// Largest first, then by name. The same app registered twice is listed once.
pub fn sort(mut list: Vec<Installed>) -> Vec<Installed> {
    list.sort_by(|a, b| b.bytes.cmp(&a.bytes).then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    let mut seen = std::collections::HashSet::new();
    list.retain(|i| seen.insert((i.name.clone(), i.publisher.clone(), i.bytes)));
    list
}

/// Splits an uninstall command into program and arguments. Many apps register a path with spaces and no quotes.
pub fn split_command(command: &str) -> Option<(String, String)> {
    let command = command.trim();
    if let Some(rest) = command.strip_prefix('"') {
        let (program, args) = rest.split_once('"')?;
        return Some((program.to_owned(), args.trim().to_owned())).filter(|(p, _)| !p.is_empty());
    }
    // ASCII lowering keeps byte positions valid in the original.
    let lower = command.to_ascii_lowercase();
    let end = lower
        .match_indices(".exe")
        .map(|(at, ext)| at + ext.len())
        .find(|end| command[*end..].chars().next().is_none_or(char::is_whitespace))
        .or_else(|| command.find(char::is_whitespace))
        .unwrap_or(command.len());
    let (program, args) = command.split_at(end);
    Some((program.to_owned(), args.trim().to_owned())).filter(|(p, _)| !p.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(name: &str) -> Entry {
        Entry { name: Some(name.into()), uninstall: Some("u.exe".into()), ..Default::default() }
    }

    #[test]
    fn names_and_sizes() {
        let app = Entry { size_kib: Some(2048), publisher: Some(" Co ".into()), ..entry(" App ") };
        let app = app.into_installed("x".into()).unwrap();
        assert_eq!((app.name.as_str(), app.publisher.as_str(), app.bytes), ("App", "Co", 2_097_152));
        let max = Entry { size_kib: Some(u32::MAX), ..entry("a") }.into_installed("x".into()).unwrap();
        assert_eq!(max.bytes, u64::from(u32::MAX) * 1024);
        assert_eq!(entry("  ").into_installed("x".into()), None);
        assert_eq!(Entry { uninstall: None, ..entry("a") }.into_installed("x".into()), None);
        assert_eq!(Entry { system_component: true, ..entry("a") }.into_installed("x".into()), None);
        assert_eq!(Entry { parent: Some("Office".into()), ..entry("a") }.into_installed("x".into()), None);
    }

    #[test]
    fn order_and_duplicates() {
        let app = |id: &str, name: &str, bytes| Installed {
            id: id.into(),
            name: name.into(),
            publisher: String::new(),
            bytes,
        };
        let ids: Vec<_> = sort(vec![app("1", "b", 0), app("2", "A", 0), app("3", "c", 9), app("4", "c", 9)])
            .into_iter()
            .map(|i| i.id)
            .collect();
        assert_eq!(ids, ["3", "2", "1"]);
    }

    #[test]
    fn commands() {
        let split = |c| split_command(c).unwrap();
        let pair = |a: &str, b: &str| (a.to_owned(), b.to_owned());
        assert_eq!(split(r#""C:\Program Files\A\u.exe" /S"#), pair(r"C:\Program Files\A\u.exe", "/S"));
        assert_eq!(split(r"C:\Program Files\A.exe.d\u.exe /x=1"), pair(r"C:\Program Files\A.exe.d\u.exe", "/x=1"));
        assert_eq!(split("MsiExec.exe /X{1-2}"), pair("MsiExec.exe", "/X{1-2}"));
        assert_eq!(split("rundll32 a.dll,Run"), pair("rundll32", "a.dll,Run"));
        assert_eq!(split_command("  "), None);
        assert_eq!(split_command(r#""unclosed"#), None);
    }
}
