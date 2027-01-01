//! The UI state is opaque JSON. Rust merges patches and reads only the switches it acts on.
use serde_json::{Map, Value};

use crate::cursor::Cursor;

pub type State = Map<String, Value>;

/// Shallow merge of top-level keys.
pub fn merge(state: &mut State, patch: State) {
    state.extend(patch);
}

/// The part of the state the operating system side acts on.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Settings {
    pub wallpaper: bool,
    pub desktop: bool,
    pub overlay: bool,
    pub replace_taskbar: bool,
    pub autostart: bool,
    pub cursor: Option<Cursor>,
    pub pinned: Vec<String>,
    pub clipboard: bool,
    pub messages: bool,
    pub calls: bool,
    pub notch: bool,
    /// The notch stays over full-screen apps.
    pub games: bool,
    pub search: bool,
    pub turbo: bool,
    /// Look for new versions by itself.
    pub updates: bool,
    /// Unix ms until which the focus guard is on duty.
    pub guard_until: Option<i64>,
    pub guard_sites: Vec<String>,
}

impl Settings {
    /// Lenient on purpose. Parts missing from an older file count as on, except those that change the PC or read
    /// notifications, which always need a clear yes.
    pub fn read(state: &State) -> Self {
        let part = |name: &str, default: bool| {
            state.get("parts").and_then(|p| p.get(name)).and_then(Value::as_bool).unwrap_or(default)
        };
        let strings = |v: Option<&Value>| -> Vec<String> {
            let all = v.and_then(Value::as_array).into_iter().flatten();
            all.filter_map(Value::as_str).map(String::from).collect()
        };
        let guard = state.get("guard");
        let guard_on = guard.and_then(|g| g.get("on")).and_then(Value::as_bool).unwrap_or(false);
        let ends_at = state.get("focus").and_then(|f| f.get("endsAt")).and_then(Value::as_f64);
        Settings {
            wallpaper: part("wallpaper", true),
            desktop: part("widgets", true),
            overlay: part("notch", true) || part("dock", false) || part("cat", true),
            // Without the dock there would be nothing left to switch apps with.
            replace_taskbar: part("replaceTaskbar", false) && part("dock", false),
            autostart: part("autostart", false),
            cursor: state.get("cursor").and_then(Cursor::read),
            pinned: strings(state.get("pinned")),
            clipboard: part("clipboard", true),
            messages: part("messages", false),
            calls: part("calls", true),
            notch: part("notch", true),
            games: part("notch", true) && part("games", true),
            search: part("search", true),
            updates: part("updates", true),
            turbo: state.get("turbo").and_then(Value::as_bool).unwrap_or(false),
            guard_until: ends_at.filter(|_| guard_on).map(|t| t as i64),
            guard_sites: strings(guard.and_then(|g| g.get("sites"))),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn obj(v: Value) -> State {
        v.as_object().cloned().unwrap()
    }

    #[test]
    fn merge_is_shallow() {
        let mut s = obj(json!({"cat": {"name": "Mo", "size": 2}, "look": "a"}));
        merge(&mut s, obj(json!({"cat": {"name": "Bo"}, "look": null})));
        assert_eq!(Value::Object(s), json!({"cat": {"name": "Bo"}, "look": null}));
    }

    #[test]
    fn settings_read_the_contract_fields() {
        let file = crate::assets::file_name(1, "png");
        let s = Settings::read(&obj(json!({
            "parts": {"wallpaper": true, "widgets": false, "notch": false, "dock": false, "replaceTaskbar": "yes"},
            "cursor": {"file": file, "size": 40, "hotX": 0, "hotY": 0}, "pinned": ["C:\\a.exe", 3]
        })));
        assert!(s.wallpaper && s.overlay && !s.desktop && !s.replace_taskbar && !s.autostart);
        assert_eq!(s.cursor.map(|c| c.file), Some(file));
        assert_eq!(Settings::read(&obj(json!({"cursor": "#ff80C0"}))).cursor, None, "a heart of older versions");
        assert_eq!(s.pinned, ["C:\\a.exe"]);
        let empty = Settings::read(&State::new());
        assert!(empty.wallpaper && empty.desktop && empty.overlay && !empty.replace_taskbar && !empty.autostart);
        let taskbar =
            |dock: bool| Settings::read(&obj(json!({"parts": {"replaceTaskbar": true, "dock": dock}}))).replace_taskbar;
        assert!(taskbar(true) && !taskbar(false));
    }

    #[test]
    fn guard_needs_both_the_switch_and_a_session() {
        let read = |on: bool, ends: Value| {
            Settings::read(&obj(json!({"guard": {"on": on, "sites": ["x"]}, "focus": {"endsAt": ends}}))).guard_until
        };
        assert_eq!(read(true, json!(1_700_000_000_000_i64)), Some(1_700_000_000_000));
        assert_eq!(read(true, Value::Null), None);
        assert_eq!(read(false, json!(5)), None);
        let empty = Settings::read(&State::new());
        assert!(empty.clipboard && empty.search && !empty.messages && !empty.turbo);
    }
}
