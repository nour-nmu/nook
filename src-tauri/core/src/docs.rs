//! Names of the JSON documents the UI may store.

const NAMES: [&str; 6] = ["notes", "board", "plans", "reading", "shelf", "reminders"];

/// File name for a known document. Anything else, path tricks included, is refused.
pub fn file_name(name: &str) -> Option<String> {
    NAMES.contains(&name).then(|| format!("{name}.json"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_known_names() {
        assert_eq!(file_name("notes").as_deref(), Some("notes.json"));
        for bad in ["", "Notes", "../notes", "notes.json", "notes\0", "state", "con"] {
            assert_eq!(file_name(bad), None, "{bad:?}");
        }
    }
}
