//! Notifications of other apps, with the user's permission from Windows.
use std::collections::HashSet;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::AppHandle;
use windows::core::Result;
use windows::UI::Notifications::Management::{
    UserNotificationListener as Listener, UserNotificationListenerAccessStatus as Access,
};
use windows::UI::Notifications::{KnownNotificationBindings, NotificationKinds, UserNotification};

use crate::log::{warn, OrWarn};
use crate::native::com::wait;
use crate::nook::{emit, Nook};

const RETRY: Duration = Duration::from_secs(60);

#[derive(Clone, Serialize)]
struct Message {
    app: String,
    title: String,
    text: String,
    at: i64,
}

/// Polls, because the change event needs a packaged app.
#[derive(Default)]
pub struct Watcher {
    /// None until the first look, which only learns what is already there.
    seen: Option<HashSet<u32>>,
    allowed: bool,
    retry_at: Option<Instant>,
}

impl Watcher {
    pub fn step(&mut self, app: &AppHandle, nook: &Nook) {
        if !nook.store.settings().messages {
            *self = Watcher::default();
            return;
        }
        if self.retry_at.is_some_and(|t| Instant::now() < t) {
            return;
        }
        if self.look(app).or_warn("messages").is_none() {
            self.allowed = false;
            self.retry_at = Some(Instant::now() + RETRY);
        }
    }

    fn look(&mut self, app: &AppHandle) -> Result<()> {
        let listener = Listener::Current()?;
        if !self.allowed {
            if wait(&listener.RequestAccessAsync()?)? != Access::Allowed {
                warn("messages", "Windows does not allow reading notifications");
                self.retry_at = Some(Instant::now() + RETRY);
                return Ok(());
            }
            self.allowed = true;
        }
        let mut now = HashSet::new();
        for notification in wait(&listener.GetNotificationsAsync(NotificationKinds::Toast)?)? {
            let id = notification.Id()?;
            now.insert(id);
            if self.seen.as_ref().is_some_and(|seen| !seen.contains(&id)) {
                // One odd notification must not hide the others.
                if let Ok(Some(message)) = read(&notification) {
                    emit(app, "message", message);
                }
            }
        }
        self.seen = Some(now);
        Ok(())
    }
}

fn read(n: &UserNotification) -> Result<Option<Message>> {
    let binding = n.Notification()?.Visual()?.GetBinding(&KnownNotificationBindings::ToastGeneric()?)?;
    let mut lines = Vec::new();
    for element in binding.GetTextElements()? {
        lines.push(element.Text()?.to_string());
    }
    lines.retain(|l| !l.trim().is_empty());
    if lines.is_empty() {
        return Ok(None);
    }
    let title = lines.remove(0);
    let app = n.AppInfo().and_then(|a| a.DisplayInfo()?.DisplayName()).map(|n| n.to_string()).unwrap_or_default();
    Ok(Some(Message { app, title, text: lines.join("\n"), at: super::now_ms() }))
}
