//! The global keyboard shortcuts.
use std::time::{Duration, Instant};

use nook_core::state::Settings;
use tauri::AppHandle;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    RegisterHotKey, UnregisterHotKey, HOT_KEY_MODIFIERS, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, VIRTUAL_KEY, VK_N,
    VK_SPACE,
};
use windows::Win32::UI::WindowsAndMessaging::{
    MsgWaitForMultipleObjects, PeekMessageW, MSG, PM_REMOVE, QS_ALLINPUT, WM_HOTKEY,
};

use super::search;
use crate::log::OrWarn;
use crate::nook::{emit_to, Nook};

const RETRY: Duration = Duration::from_secs(10);

struct Shortcut {
    name: &'static str,
    keys: (HOT_KEY_MODIFIERS, VIRTUAL_KEY),
    wanted: fn(&Settings) -> bool,
    run: fn(&AppHandle, &Nook),
    registered: bool,
    retry_at: Option<Instant>,
}

/// All steps run on one thread, which is where Windows delivers the keys.
pub struct Shortcuts([Shortcut; 2]);

impl Default for Shortcuts {
    fn default() -> Self {
        let shortcut =
            |name, keys, wanted, run| Shortcut { name, keys, wanted, run, registered: false, retry_at: None };
        Shortcuts([
            shortcut("Alt+Space", (MOD_ALT, VK_SPACE), |s| s.search, search::toggle),
            // For games, which often keep the mouse to themselves.
            shortcut(
                "Ctrl+Alt+N",
                (MOD_CONTROL | MOD_ALT, VK_N),
                |s| s.notch,
                |app, _| {
                    emit_to(app, "overlay", "notch-toggle", ());
                },
            ),
        ])
    }
}

impl Shortcuts {
    pub fn step(&mut self, app: &AppHandle, nook: &Nook) {
        let (settings, ready) = (nook.store.settings(), !nook.store.is_first_run());
        for (id, s) in (1..).zip(&mut self.0) {
            let want = ready && (s.wanted)(&settings);
            if want && !s.registered && s.retry_at.is_none_or(|t| Instant::now() >= t) {
                let (modifiers, key) = s.keys;
                // SAFETY: registers for this thread. Dropped by Windows when the thread ends.
                let result = unsafe { RegisterHotKey(None, id, modifiers | MOD_NOREPEAT, key.0.into()) };
                s.registered = result.or_warn(&format!("{} is taken by another program", s.name)).is_some();
                s.retry_at = Some(Instant::now() + RETRY);
            } else if !want && s.registered {
                // SAFETY: registered above on this thread.
                let _ = unsafe { UnregisterHotKey(None, id) };
                s.registered = false;
                s.retry_at = None;
            }
        }
        let mut message = MSG::default();
        // SAFETY: waits with a limit and reads this thread's own queue.
        unsafe {
            MsgWaitForMultipleObjects(None, false, 250, QS_ALLINPUT);
            while PeekMessageW(&mut message, None, 0, 0, PM_REMOVE).as_bool() {
                let pressed = (1..).zip(&self.0).find(|(id, _)| message.wParam.0 == *id);
                if let (WM_HOTKEY, Some((_, s))) = (message.message, pressed) {
                    (s.run)(app, nook);
                }
            }
        }
    }
}
