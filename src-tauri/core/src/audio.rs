//! Grouping of per-process audio sessions into one row per app.
use serde::Serialize;

pub const MASTER: &str = "master";
pub const SYSTEM: &str = "system";

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct AudioSession {
    pub id: String,
    pub name: String,
    pub icon: Option<String>,
    pub volume: f32,
    pub muted: bool,
}

/// A speaker or microphone. `used` is the one Windows gives to apps that do not choose.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Device {
    pub id: String,
    pub name: String,
    pub used: bool,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Devices {
    pub outputs: Vec<Device>,
    pub inputs: Vec<Device>,
}

/// One live session as Windows reports it. `path` is empty for system sounds.
#[derive(Clone, Debug)]
pub struct RawSession {
    pub path: String,
    pub volume: f32,
    pub muted: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Group {
    pub id: String,
    pub path: String,
    pub volume: f32,
    pub muted: bool,
}

/// Process name, lower case.
pub fn session_id(path: &str) -> String {
    if path.is_empty() {
        SYSTEM.to_owned()
    } else {
        crate::apps::file_name(path).to_lowercase()
    }
}

/// The loudest session speaks for the group, which is muted only when all of it is.
pub fn group(sessions: &[RawSession]) -> Vec<Group> {
    let mut groups: Vec<Group> = Vec::new();
    for s in sessions {
        let id = session_id(&s.path);
        match groups.iter_mut().find(|g| g.id == id) {
            Some(g) => {
                g.volume = g.volume.max(s.volume);
                g.muted &= s.muted;
            }
            None => groups.push(Group { id, path: s.path.clone(), volume: s.volume, muted: s.muted }),
        }
    }
    groups
}

/// Volume from the UI, safe to hand to Core Audio.
pub fn clamp_volume(v: f32) -> f32 {
    if v.is_finite() {
        v.clamp(0.0, 1.0)
    } else {
        0.0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn groups_by_process_name() {
        let raw = |path: &str, volume, muted| RawSession { path: path.into(), volume, muted };
        let g = group(&[raw(r"C:\Chrome.exe", 0.4, true), raw("", 1.0, false), raw(r"D:\chrome.exe", 0.8, false)]);
        assert_eq!(g.len(), 2);
        assert_eq!((g[0].id.as_str(), g[0].volume, g[0].muted), ("chrome.exe", 0.8, false));
        assert_eq!(g[1].id, SYSTEM);
    }

    #[test]
    fn volume_is_clamped() {
        assert_eq!(clamp_volume(1.7), 1.0);
        assert_eq!(clamp_volume(f32::NAN), 0.0);
    }
}
