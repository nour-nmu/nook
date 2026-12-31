//! Now playing model and change detection.
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Media {
    pub title: String,
    pub artist: String,
    pub playing: bool,
    pub position_ms: i64,
    pub duration_ms: i64,
    pub at: i64,
    pub art: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MediaAction {
    Toggle,
    Next,
    Prev,
    Seek,
}

/// 100 ns ticks since 1601 to Unix ms. None for the zero dates apps report before their first timeline update.
pub fn ticks_to_unix_ms(ticks: i64) -> Option<i64> {
    const EPOCH_MS: i64 = 11_644_473_600_000;
    Some(ticks / 10_000 - EPOCH_MS).filter(|ms| *ms > 0)
}

impl Media {
    fn position_at(&self, at: i64) -> i64 {
        if self.playing {
            self.position_ms + (at - self.at)
        } else {
            self.position_ms
        }
    }
}

/// Playback simply advancing is not a change. A jump of more than 1.5 s is.
pub fn changed(old: Option<&Media>, new: Option<&Media>) -> bool {
    match (old, new) {
        (None, None) => false,
        (Some(a), Some(b)) => {
            a.title != b.title
                || a.artist != b.artist
                || a.playing != b.playing
                || a.duration_ms != b.duration_ms
                || a.art != b.art
                || (a.position_at(b.at) - b.position_ms).abs() > 1500
        }
        _ => true,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn song(position_ms: i64, at: i64) -> Media {
        Media { title: "t".into(), artist: "a".into(), playing: true, position_ms, duration_ms: 60_000, at, art: None }
    }

    #[test]
    fn advancing_is_not_a_change_but_seeking_is() {
        let a = song(1_000, 10_000);
        assert!(!changed(Some(&a), Some(&song(6_000, 15_000))));
        assert!(changed(Some(&a), Some(&song(40_000, 15_000))));
        assert!(changed(Some(&a), Some(&Media { playing: false, ..a.clone() })));
        assert!(changed(Some(&a), None) && !changed(None, None));
    }

    #[test]
    fn tick_conversion() {
        assert_eq!(ticks_to_unix_ms(116_444_736_000_000_000 + 10_000), Some(1));
        assert_eq!(ticks_to_unix_ms(0), None);
    }

    #[test]
    fn json_shape() {
        let v = serde_json::to_value(song(1, 2)).unwrap();
        assert!(v.get("positionMs").is_some() && v.get("durationMs").is_some());
        assert_eq!(serde_json::from_str::<MediaAction>("\"prev\"").unwrap(), MediaAction::Prev);
    }
}
