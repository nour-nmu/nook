//! Junk: which fixed places are cleaned. How is decided in `nook_core::junk`, where the safety rules live.
use std::path::PathBuf;
use std::time::SystemTime;

use nook_core::junk::{clean, measure, Junk, Pick};
use tauri::AppHandle;
use windows::core::{Owned, HSTRING, PWSTR};
use windows::Win32::Foundation::{LocalFree, HANDLE, HLOCAL};
use windows::Win32::Security::Authorization::ConvertSidToStringSidW;
use windows::Win32::Security::{GetTokenInformation, TokenUser, TOKEN_QUERY, TOKEN_USER};
use windows::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};
use windows::Win32::UI::Shell::{SHChangeNotify, SHCNE_UPDATEDIR, SHCNF_PATHW};

use super::disks;
use crate::commands::{run, Reply};
use crate::lock;
use crate::native::known;

const BIN: &str = "bin";

struct Place {
    id: &'static str,
    name: &'static str,
    roots: Vec<(PathBuf, Pick)>,
}

fn places() -> Vec<Place> {
    let mut places = Vec::new();
    if let Some(local) = known::local_app_data() {
        let place = |id, name, dir: &str, pick| Place { id, name, roots: vec![(local.join(dir), pick)] };
        places.push(place("temp", "Temporary files", "Temp", Pick::All));
        let thumbs = Pick::Files("thumbcache_", ".db");
        places.push(place("thumbs", "Thumbnail cache", "Microsoft\\Windows\\Explorer", thumbs));
        places.push(place("dumps", "Crash reports", "CrashDumps", Pick::Files("", ".dmp")));
    }
    if let Some(user) = user_sid() {
        let bins = disks::fixed_drives().into_iter().map(|d| (d.join("$Recycle.Bin").join(&user), Pick::Bin));
        places.push(Place { id: BIN, name: "Recycle bin", roots: bins.collect() });
    }
    places
}

/// The current user's security id, which names their folder in each recycle bin.
fn user_sid() -> Option<String> {
    // SAFETY: the buffer is aligned for TOKEN_USER and as large as Windows asked for; the string is freed once.
    unsafe {
        let mut token = HANDLE::default();
        OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token).ok()?;
        let token = Owned::new(token);
        let mut size = 0;
        let _ = GetTokenInformation(*token, TokenUser, None, 0, &mut size);
        let mut buf = vec![0u64; (size as usize).div_ceil(8).max(1)];
        GetTokenInformation(*token, TokenUser, Some(buf.as_mut_ptr().cast()), size, &mut size).ok()?;
        let user = &*buf.as_ptr().cast::<TOKEN_USER>();
        let mut text = PWSTR::null();
        ConvertSidToStringSidW(user.User.Sid, &mut text).ok()?;
        let sid = text.to_string().ok();
        LocalFree(Some(HLOCAL(text.0.cast())));
        sid.filter(|s| s.starts_with("S-1-"))
    }
}

#[tauri::command]
pub async fn junk_scan(app: AppHandle) -> Reply<Vec<Junk>> {
    run(app, |_, _| {
        let now = SystemTime::now();
        let size = |p: &Place| p.roots.iter().map(|(root, pick)| measure(root, *pick, now)).sum();
        places().iter().map(|p| Junk { id: p.id.into(), name: p.name.into(), bytes: size(p) }).collect()
    })
    .await
}

/// Ids choose among the fixed places. Nothing the UI sends becomes a path.
#[tauri::command]
pub async fn junk_clean(app: AppHandle, ids: Vec<String>) -> Reply<u64> {
    run(app, move |_, nook| {
        let _one_at_a_time = lock(&nook.tools.cleaning);
        let now = SystemTime::now();
        let chosen: Vec<Place> = places().into_iter().filter(|p| ids.iter().any(|id| id == p.id)).collect();
        let freed = chosen.iter().flat_map(|p| &p.roots).map(|(root, pick)| clean(root, *pick, now)).sum();
        for (bin, _) in chosen.iter().filter(|p| p.id == BIN).flat_map(|p| &p.roots) {
            // Refreshes open windows and the desktop icon.
            let path = HSTRING::from(bin.as_os_str());
            // SAFETY: the path outlives the call, which copies it.
            unsafe { SHChangeNotify(SHCNE_UPDATEDIR, SHCNF_PATHW, Some(path.as_ptr().cast()), None) };
        }
        freed
    })
    .await
}
