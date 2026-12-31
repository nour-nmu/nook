//! Installed programs and starting their own uninstallers.
use nook_core::installed::{sort, split_command, Entry, Installed};
use tauri::AppHandle;
use windows::Win32::System::Registry::{
    HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_WOW64_32KEY, KEY_WOW64_64KEY, REG_SAM_FLAGS,
};

use crate::commands::{run, Reply};
use crate::log::{warn, OrWarn};
use crate::native::apps::shell_run;
use crate::native::com;
use crate::native::registry::Key;

const PATH: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall";
const PLACES: [(&str, HKEY, REG_SAM_FLAGS); 3] = [
    ("user", HKEY_CURRENT_USER, KEY_WOW64_64KEY),
    ("machine", HKEY_LOCAL_MACHINE, KEY_WOW64_64KEY),
    ("machine32", HKEY_LOCAL_MACHINE, KEY_WOW64_32KEY),
];

fn entry(key: &Key, child: &str) -> Entry {
    Entry {
        name: key.text(child, "DisplayName"),
        publisher: key.text(child, "Publisher"),
        size_kib: key.number(child, "EstimatedSize"),
        uninstall: key.text(child, "UninstallString"),
        system_component: key.number(child, "SystemComponent") == Some(1),
        parent: key.text(child, "ParentKeyName"),
    }
}

/// An id is `<place>/<key name>`. The command is read from the registry again, never taken from the UI.
fn uninstall_command(id: &str) -> Option<String> {
    let (place, child) = id.split_once('/')?;
    let (_, root, view) = PLACES.into_iter().find(|(name, ..)| *name == place)?;
    let key = Key::open(root, PATH, view)?;
    // Only names that are really listed, so nothing like `..\other` gets through.
    key.children().iter().any(|c| c == child).then(|| entry(&key, child).uninstall)?
}

#[tauri::command]
pub async fn installed_get(app: AppHandle) -> Reply<Vec<Installed>> {
    run(app, |_, _| {
        let mut all = Vec::new();
        for (place, root, view) in PLACES {
            let Some(key) = Key::open(root, PATH, view) else { continue };
            for child in key.children() {
                all.extend(entry(&key, &child).into_installed(format!("{place}/{child}")));
            }
        }
        sort(all)
    })
    .await
}

#[tauri::command]
pub async fn uninstall(app: AppHandle, id: String) -> Reply<()> {
    run(app, move |_, _| {
        let Some((program, args)) = uninstall_command(&id).as_deref().and_then(split_command) else {
            return warn("uninstall", "no uninstaller registered");
        };
        // Through the shell, so that Windows asks for administrator rights where needed.
        com::sta(|| shell_run(&program, &args, None)).or_warn("uninstall");
    })
    .await
}
