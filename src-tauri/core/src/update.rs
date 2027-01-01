//! Which release on GitHub is an update, and what to trust about it.
use serde::Serialize;
use serde_json::Value;

/// The only repository that updates come from.
pub const LATEST: &str = "https://api.github.com/repos/nour-nmu/nook/releases/latest";
pub const FILES: &str = "https://github.com/nour-nmu/nook/releases/download/";
const FILE: &str = "Nook-Setup.exe";
/// Far above the size of the installer.
const MAX_BYTES: u64 = 200 << 20;
const MAX_NOTES: usize = 2000;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Release {
    pub version: String,
    pub notes: String,
    pub url: String,
    pub bytes: u64,
    /// What GitHub computed when the file was uploaded, in lower-case hex.
    pub sha256: String,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Stage {
    /// Nothing known yet, or nothing newer.
    #[default]
    Idle,
    Checking,
    Available,
    Downloading,
    Installing,
}

/// What the UI shows.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Status {
    pub current: &'static str,
    pub stage: Stage,
    /// The newer version, once one is known.
    pub version: Option<String>,
    pub notes: String,
    /// 0..1 while downloading.
    pub progress: f64,
    pub error: Option<String>,
    /// This start follows an update.
    pub updated: bool,
}

/// `1.2.3`, with or without a leading v. Pre-releases are not offered to anyone.
fn numbers(version: &str) -> Option<[u32; 3]> {
    let mut parts = version.strip_prefix('v').unwrap_or(version).split('.');
    let mut next = || {
        let part = parts.next()?;
        part.bytes().all(|b| b.is_ascii_digit()).then(|| part.parse().ok())?
    };
    let all = [next()?, next()?, next()?];
    parts.next().is_none().then_some(all)
}

pub fn is_newer(version: &str, than: &str) -> bool {
    matches!((numbers(version), numbers(than)), (Some(a), Some(b)) if a > b)
}

/// The release in GitHub's answer if it is newer than `current`. `files` is where its installer must lie.
pub fn parse(body: &str, current: &str, files: &str) -> Result<Option<Release>, &'static str> {
    let release: Value = serde_json::from_str(body).map_err(|_| "the answer is not JSON")?;
    let tag = release["tag_name"].as_str().ok_or("the release has no version")?;
    let flag = |name: &str| release[name].as_bool().unwrap_or(false);
    if flag("draft") || flag("prerelease") || !is_newer(tag, current) {
        return Ok(None);
    }
    let assets = release["assets"].as_array().ok_or("the release has no files")?;
    let asset = assets.iter().find(|a| a["name"] == FILE).ok_or("the release has no installer")?;
    let url = asset["browser_download_url"].as_str().filter(|u| u.starts_with(files)).ok_or("unexpected address")?;
    let sha256 = asset["digest"].as_str().and_then(|d| d.strip_prefix("sha256:")).unwrap_or_default();
    if sha256.len() != 64 || !sha256.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')) {
        return Err("the installer has no fingerprint");
    }
    let bytes = asset["size"].as_u64().filter(|n| (1..=MAX_BYTES).contains(n)).ok_or("unexpected size")?;
    Ok(Some(Release {
        version: tag.trim_start_matches('v').to_owned(),
        notes: release["body"].as_str().unwrap_or_default().chars().take(MAX_NOTES).collect(),
        url: url.to_owned(),
        bytes,
        sha256: sha256.to_owned(),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn answer() -> Value {
        json!({
            "tag_name": "v0.10.0", "body": "- Faster", "draft": false, "prerelease": false,
            "assets": [
                { "name": "notes.txt" },
                { "name": FILE, "size": 2_400_000, "digest": format!("sha256:{}", "ab".repeat(32)),
                  "browser_download_url": format!("{FILES}v0.10.0/{FILE}") },
            ],
        })
    }
    fn read(v: &Value) -> Result<Option<Release>, &'static str> {
        parse(&v.to_string(), "0.9.9", FILES)
    }

    #[test]
    fn versions() {
        for (a, b) in [("v0.10.0", "0.9.9"), ("1.0.0", "0.99.99"), ("0.3.1", "0.3.0")] {
            assert!(is_newer(a, b) && !is_newer(b, a), "{a} {b}");
        }
        for bad in ["0.3.0", "", "v1", "1.0", "1.0.0.0", "1.0.0-beta", "1.0.+1", "1.0.", "99999999999.0.0"] {
            assert!(!is_newer(bad, "0.3.0"), "{bad}");
        }
    }

    #[test]
    fn a_newer_release_is_read() {
        let r = read(&answer()).unwrap().unwrap();
        assert_eq!((r.version.as_str(), r.notes.as_str(), r.bytes), ("0.10.0", "- Faster", 2_400_000));
        assert!(r.url.ends_with("/v0.10.0/Nook-Setup.exe"));
        assert_eq!(parse(&answer().to_string(), "0.10.0", FILES), Ok(None));
        for flag in ["draft", "prerelease"] {
            let mut a = answer();
            a[flag] = json!(true);
            assert_eq!(read(&a), Ok(None));
        }
    }

    #[test]
    fn anything_odd_is_refused() {
        let broken: [(&str, Value); 7] = [
            ("digest", Value::Null),
            ("digest", json!("sha256:abc")),
            ("digest", json!(format!("sha256:{}", "ZZ".repeat(32)))),
            ("size", json!(0)),
            ("size", json!(MAX_BYTES + 1)),
            ("browser_download_url", json!("https://github.com/someone/nook/releases/download/v1/Nook-Setup.exe")),
            ("name", json!("Other.exe")),
        ];
        for (field, value) in broken {
            let mut a = answer();
            a["assets"][1][field] = value.clone();
            assert!(read(&a).is_err(), "{field} {value}");
        }
        assert!(parse("<html>", "0.1.0", FILES).is_err());
        assert!(parse("{}", "0.1.0", FILES).is_err());
    }
}
