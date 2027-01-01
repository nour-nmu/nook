//! Making sense of the buttons and labels in the windows of calling apps. Only English names are known.
use serde::Serialize;

/// An incoming call.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Ring {
    pub app: &'static str,
    pub name: String,
    pub video: bool,
}

/// What Discord shows about the voice channel one is in. None where it shows nothing.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Voice {
    pub channel: Option<String>,
    pub muted: Option<bool>,
    pub deafened: Option<bool>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Button {
    Accept,
    Decline,
    Mute,
    Deafen,
    Leave,
}

fn plain(name: &str) -> String {
    name.trim().to_lowercase()
}

/// The button's meaning, and whether its name says that it is switched on.
pub fn button(name: &str) -> Option<(Button, bool)> {
    Some(match plain(name).as_str() {
        "accept" | "answer" | "join call" | "accept call" | "answer call" | "accept voice call"
        | "accept video call" | "answer voice call" | "answer video call" => (Button::Accept, false),
        "decline" | "reject" | "dismiss" | "ignore" | "decline call" | "reject call" | "dismiss call" => {
            (Button::Decline, false)
        }
        "mute" | "turn off microphone" => (Button::Mute, false),
        "unmute" | "turn on microphone" => (Button::Mute, true),
        "deafen" => (Button::Deafen, false),
        "undeafen" => (Button::Deafen, true),
        "disconnect" | "leave call" => (Button::Leave, false),
        _ => return None,
    })
}

/// "Discord" or "WhatsApp" for the programs and notifications of these apps.
pub fn app_named(text: &str) -> Option<&'static str> {
    let text = plain(text);
    ["Discord", "WhatsApp"].into_iter().find(|app| text.starts_with(&app.to_lowercase()))
}

/// The app that owns a window, by program and title. Store apps live in a frame that belongs to Windows.
pub fn app_of(program: &str, title: &str) -> Option<&'static str> {
    match program.to_lowercase().as_str() {
        "applicationframehost.exe" => app_named(title),
        program => app_named(program),
    }
}

const CALLING: [&str; 4] = [" is calling you", " is calling", " is inviting you to a call", " started a call"];
const INCOMING: [&str; 6] = [
    "incoming voice call from ",
    "incoming video call from ",
    "incoming call from ",
    "call from ",
    "voice call from ",
    "video call from ",
];

/// Says what kind of call it is rather than who calls.
fn is_label(text: &str) -> bool {
    let text = plain(text);
    button(&text).is_some()
        || app_named(&text).is_some()
        || text.starts_with("incoming")
        || text.ends_with("calling")
        || text.ends_with("calling…")
        || text.ends_with("calling...")
        || matches!(
            text.as_str(),
            "voice call"
                | "video call"
                | "ringing"
                | "ringing…"
                | "ringing..."
                | "notification"
                | "settings"
                | "close"
                | "new notification"
        )
        || !text.chars().any(char::is_alphanumeric)
}

/// Who calls, from the labels around the two buttons.
pub fn ring(app: &'static str, labels: &[String]) -> Ring {
    let sentence = labels.iter().find_map(|label| {
        let (text, low) = (label.trim(), plain(label));
        // Lower case can change the length of a name, so each part is only cut where it lines up.
        let before = CALLING.iter().find(|end| low.ends_with(**end)).and_then(|end| text.get(..text.len() - end.len()));
        before.or_else(|| {
            INCOMING.iter().find(|start| low.starts_with(**start)).and_then(|start| text.get(start.len()..))
        })
    });
    let name = sentence.or_else(|| labels.iter().map(|l| l.trim()).find(|l| !is_label(l))).unwrap_or(app);
    Ring { app, name: name.trim().chars().take(60).collect(), video: labels.iter().any(|l| plain(l).contains("video")) }
}

/// The channel, from the labels around Discord's Disconnect button: "General / My server".
pub fn channel(labels: &[String]) -> Option<String> {
    let status = |l: &str| {
        let l = plain(l);
        l.ends_with("connected")
            || l.ends_with("connecting")
            || l.contains("ping")
            || l.contains("krisp")
            || l.ends_with(" ms")
    };
    let mut names = labels.iter().map(|l| l.trim()).filter(|l| !is_label(l) && !status(l));
    let name = labels.iter().map(|l| l.trim()).find(|l| l.contains(" / ")).or_else(|| names.next())?;
    Some(name.chars().take(80).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn texts(all: &[&str]) -> Vec<String> {
        all.iter().map(|t| (*t).to_owned()).collect()
    }

    #[test]
    fn buttons() {
        assert_eq!(button(" Join Call "), Some((Button::Accept, false)));
        assert_eq!(button("Unmute"), Some((Button::Mute, true)));
        assert_eq!(button("Undeafen"), Some((Button::Deafen, true)));
        for other in ["Mute Anna", "Accept all cookies", "Declined", ""] {
            assert_eq!(button(other), None, "{other}");
        }
    }

    #[test]
    fn owners() {
        assert_eq!(app_of("DiscordCanary.exe", "x"), Some("Discord"));
        assert_eq!(app_of("WhatsApp.Root.exe", ""), Some("WhatsApp"));
        assert_eq!(app_of("ApplicationFrameHost.exe", "WhatsApp"), Some("WhatsApp"));
        assert_eq!(app_of("chrome.exe", "WhatsApp"), None);
        assert_eq!(app_of("ApplicationFrameHost.exe", "Mail"), None);
    }

    #[test]
    fn callers() {
        let name = |t: &[&str]| ring("WhatsApp", &texts(t)).name;
        assert_eq!(name(&["Incoming voice call", "Anna Blue", "Decline", "Accept"]), "Anna Blue");
        assert_eq!(name(&["WhatsApp", "Incoming video call from Ömer İ"]), "Ömer İ");
        assert_eq!(name(&["Sam is calling you"]), "Sam");
        assert_eq!(name(&["Calling…", "•"]), "WhatsApp");
        assert_eq!(name(&[]), "WhatsApp");
        assert!(ring("WhatsApp", &texts(&["Incoming video call", "Anna"])).video);
        assert!(!ring("Discord", &texts(&["Incoming Call", "Anna"])).video);
    }

    #[test]
    fn channels() {
        assert_eq!(channel(&texts(&["Voice Connected", "General / Cat club"])).as_deref(), Some("General / Cat club"));
        assert_eq!(channel(&texts(&["Voice Connected", "24 ms", "General"])).as_deref(), Some("General"));
        assert_eq!(channel(&texts(&["RTC Connecting", "Disconnect"])), None);
    }
}
