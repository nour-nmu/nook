//! Focus guard: which browser windows show a distracting site, and how often one may be closed.
use std::time::{Duration, Instant};

const BROWSERS: [&str; 14] = [
    "chrome.exe",
    "msedge.exe",
    "firefox.exe",
    "brave.exe",
    "opera.exe",
    "vivaldi.exe",
    "arc.exe",
    "zen.exe",
    "librewolf.exe",
    "waterfox.exe",
    "floorp.exe",
    "chromium.exe",
    "thorium.exe",
    "duckduckgo.exe",
];

const MIN_GAP: Duration = Duration::from_secs(2);

pub fn is_browser(path: &str) -> bool {
    let name = crate::apps::file_name(path);
    BROWSERS.iter().any(|b| b.eq_ignore_ascii_case(name))
}

/// `https://www.youtube.com/feed` and `youtube.com` both become `youtube`, since titles show names, not addresses.
fn site_name(site: &str) -> String {
    let site = site.trim().to_lowercase();
    let host = site.rsplit("://").next().unwrap_or_default().split('/').next().unwrap_or_default();
    let host = host.strip_prefix("www.").unwrap_or(host);
    host.split_once('.').map_or(host, |(name, _)| name).trim().to_owned()
}

/// First site named in the title, as a whole word: `x` does not match "example".
pub fn matching_site<'a>(title: &str, sites: &'a [String]) -> Option<&'a str> {
    let title = title.to_lowercase();
    sites.iter().map(String::as_str).find(|site| {
        let name = site_name(site);
        !name.is_empty()
            && title.match_indices(&name).any(|(at, _)| {
                let before = title[..at].chars().next_back();
                let after = title[at + name.len()..].chars().next();
                ![before, after].into_iter().flatten().any(char::is_alphanumeric)
            })
    })
}

#[derive(Default)]
pub struct RateLimit(Option<Instant>);

impl RateLimit {
    pub fn allows(&self, now: Instant) -> bool {
        self.0.is_none_or(|last| now.duration_since(last) >= MIN_GAP)
    }

    pub fn used(&mut self, now: Instant) {
        self.0 = Some(now);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn titles() {
        let sites = ["youtube.com", "X", "https://www.Reddit.com/r/all", " ", "hacker news"].map(String::from);
        let hit = |title| matching_site(title, &sites);
        assert_eq!(hit("Cats - YouTube - Google Chrome"), Some("youtube.com"));
        assert_eq!(hit("Home / X — Mozilla Firefox"), Some("X"));
        assert_eq!(hit("r/cats - reddit"), Some("https://www.Reddit.com/r/all"));
        assert_eq!(hit("Hacker News"), Some("hacker news"));
        assert_eq!(hit("Example exam - Mozilla Firefox"), None);
        assert_eq!(hit("Youtubers explained"), None);
        assert_eq!(matching_site("anything", &[]), None);
        assert_eq!(matching_site("naïve Éx", &["x".into()]), None);
    }

    #[test]
    fn browsers() {
        assert!(is_browser(r"C:\Program Files\Google\Chrome\Application\CHROME.EXE"));
        assert!(!is_browser(r"C:\chrome.exe\notepad.exe"));
    }

    #[test]
    fn at_most_one_per_two_seconds() {
        let start = Instant::now();
        let mut limit = RateLimit::default();
        assert!(limit.allows(start));
        limit.used(start);
        assert!(!limit.allows(start + Duration::from_millis(1999)));
        assert!(limit.allows(start + Duration::from_secs(2)));
    }
}
