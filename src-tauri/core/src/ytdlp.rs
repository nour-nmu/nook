//! Building yt-dlp arguments and reading its output. The program is started directly, never through a shell.
use serde::Serialize;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Status {
    Working,
    Done,
    Failed,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Download {
    pub id: u32,
    pub title: String,
    /// 0 to 100.
    pub percent: f64,
    pub status: Status,
    pub path: Option<String>,
    pub error: Option<String>,
}

const TITLE: &str = "nook-title ";
const PERCENT: &str = "nook-percent ";
const FILE: &str = "nook-file ";

/// http or https with a host, and nothing that could not be in a pasted link.
pub fn is_web_url(url: &str) -> bool {
    let rest = ["https://", "http://"].iter().find_map(|scheme| {
        let (head, rest) = url.split_at_checked(scheme.len())?;
        head.eq_ignore_ascii_case(scheme).then_some(rest)
    });
    url.len() <= 4096
        && !url.chars().any(|c| c.is_whitespace() || c.is_control() || c == '"')
        && rest.is_some_and(|r| r.starts_with(|c: char| c.is_alphanumeric() || c == '['))
}

/// Host of a web URL, used as the title until the real one is known.
pub fn host(url: &str) -> &str {
    let rest = url.split_once("://").map_or(url, |(_, r)| r);
    rest.split(['/', '?', '#']).next().unwrap_or(rest)
}

pub fn args(url: &str, folder: &str, audio_only: bool, premiere: bool) -> Vec<String> {
    let title = format!("before_dl:{TITLE}%(title)s");
    let file = format!("after_move:{FILE}%(filepath)s");
    let progress = format!("download:{PERCENT}%(progress._percent_str)s");
    let mut args = vec![
        // The user's own yt-dlp config could rename files or run commands.
        "--ignore-config",
        "--no-playlist",
        "--windows-filenames",
        "--encoding",
        "utf-8",
        "--color",
        "never",
        "--newline",
        "--progress",
        "--no-simulate",
        "--print",
        &title,
        "--print",
        &file,
        "--progress-template",
        &progress,
        "--paths",
        folder,
        "--output",
        "%(title).150B [%(id)s].%(ext)s",
    ];
    args.extend(match (audio_only, premiere) {
        (true, _) => ["--format", "ba/b", "--extract-audio", "--audio-format", "mp3"].as_slice(),
        // Premiere cannot open VP9, AV1 or Opus, so there is no fallback to them.
        (_, true) => &[
            "--format",
            "bv[vcodec^=avc1]+ba[acodec^=mp4a]/b[vcodec^=avc1][acodec^=mp4a]",
            "--merge-output-format",
            "mp4",
        ],
        _ => &["--format", "bv+ba/b", "--merge-output-format", "mp4"],
    });
    args.extend(["--", url]);
    args.into_iter().map(String::from).collect()
}

#[derive(Debug, PartialEq)]
pub enum Line {
    Title(String),
    Percent(f64),
    File(String),
}

pub fn parse_line(line: &str) -> Option<Line> {
    let line = line.trim();
    if let Some(title) = line.strip_prefix(TITLE) {
        return Some(Line::Title(title.trim().to_owned()));
    }
    if let Some(file) = line.strip_prefix(FILE) {
        return Some(Line::File(file.to_owned()));
    }
    let percent: f64 = line.strip_prefix(PERCENT)?.trim().trim_end_matches('%').parse().ok()?;
    percent.is_finite().then(|| Line::Percent(percent.clamp(0.0, 100.0)))
}

/// The useful part of an error line: `ERROR: [site] id: Video unavailable` becomes `Video unavailable`.
pub fn parse_error(line: &str) -> Option<String> {
    let text = line.trim().strip_prefix("ERROR:")?.trim();
    let text = match text.strip_prefix('[').and_then(|t| t.split_once("] ")) {
        Some((_, rest)) => rest.split_once(": ").map_or(rest, |(_, message)| message),
        None => text,
    };
    // Hints for people who typed the command themselves.
    let text = [". Use --", "; please report", ". See "].iter().fold(text, |t, hint| t.split(hint).next().unwrap_or(t));
    Some(text.chars().take(200).collect())
}

impl Download {
    pub fn new(id: u32, title: &str) -> Self {
        Download { id, title: title.to_owned(), percent: 0.0, status: Status::Working, path: None, error: None }
    }

    /// Video and audio come one after the other and each count to 100, so the bar never moves back.
    pub fn apply(&mut self, line: Line) {
        match line {
            Line::Title(t) if !t.is_empty() => self.title = t,
            Line::Title(_) => {}
            Line::Percent(p) => self.percent = self.percent.max(p),
            Line::File(f) => self.path = Some(f),
        }
    }

    pub fn finish(&mut self, error: Option<String>) {
        match error {
            None => (self.status, self.percent) = (Status::Done, 100.0),
            Some(e) => (self.status, self.error) = (Status::Failed, Some(e)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn urls() {
        for ok in ["https://youtu.be/a?b=c&d", "HTTP://example.com", "https://[::1]/x", "https://пример.рф/"] {
            assert!(is_web_url(ok), "{ok}");
        }
        for bad in [
            "file:///c:/a",
            "javascript:alert(1)",
            "--exec=calc",
            "https://",
            "https://-x",
            "https://a b",
            "http:/a",
            "é",
            "",
        ] {
            assert!(!is_web_url(bad), "{bad}");
        }
        assert_eq!(host("https://youtu.be/a?b"), "youtu.be");
    }

    #[test]
    fn url_is_always_last_after_the_separator() {
        for (audio, premiere) in [(false, false), (true, false), (false, true), (true, true)] {
            let a = args("https://x.y/--exec", r"C:\Users\me\Down loads", audio, premiere);
            assert_eq!(a[a.len() - 2..], ["--", "https://x.y/--exec"]);
            assert_eq!(a.iter().filter(|s| *s == "--").count(), 1);
            assert_eq!(a[0], "--ignore-config");
            assert!(a.iter().any(|s| s == r"C:\Users\me\Down loads"));
            assert_eq!(a.iter().any(|s| s == "--extract-audio"), audio);
            assert_eq!(a.iter().any(|s| s.contains("avc1")), premiere && !audio);
        }
    }

    #[test]
    fn progress() {
        let mut d = Download::new(1, "x.y");
        for line in
            ["nook-title A song", "nook-percent  42.5%", "[youtube] noise", "nook-percent   3.0%", "nook-percent N/A"]
        {
            if let Some(l) = parse_line(line) {
                d.apply(l);
            }
        }
        assert_eq!((d.title.as_str(), d.percent), ("A song", 42.5));
        d.apply(parse_line("nook-file C:\\v\\A song.mp4\r\n").unwrap());
        d.finish(None);
        assert_eq!((d.path.as_deref(), d.percent, d.status), (Some("C:\\v\\A song.mp4"), 100.0, Status::Done));
    }

    #[test]
    fn errors() {
        assert_eq!(parse_error("ERROR: [youtube] abc: Video unavailable").as_deref(), Some("Video unavailable"));
        assert_eq!(parse_error("ERROR: ffmpeg not found").as_deref(), Some("ffmpeg not found"));
        assert_eq!(
            parse_error("ERROR: [generic] clip: Requested format is not available. Use --list-formats for a list")
                .as_deref(),
            Some("Requested format is not available")
        );
        assert_eq!(parse_error("WARNING: old"), None);
    }
}
