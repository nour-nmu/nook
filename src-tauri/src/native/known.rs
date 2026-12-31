//! Known folders of the current user.
use std::path::PathBuf;

use windows::core::GUID;
use windows::Win32::System::Com::CoTaskMemFree;
use windows::Win32::UI::Shell::{
    FOLDERID_CommonPrograms, FOLDERID_Desktop, FOLDERID_Documents, FOLDERID_Downloads, FOLDERID_LocalAppData,
    FOLDERID_Music, FOLDERID_Pictures, FOLDERID_Profile, FOLDERID_Programs, FOLDERID_Videos, SHGetKnownFolderPath,
    KF_FLAG_DEFAULT,
};

fn folder(id: &GUID) -> Option<PathBuf> {
    // SAFETY: the returned string is NUL terminated and freed exactly once.
    unsafe {
        let raw = SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None).ok()?;
        let path = raw.to_string().ok();
        CoTaskMemFree(Some(raw.0.cast()));
        path.map(PathBuf::from)
    }
}

pub fn downloads() -> Option<PathBuf> {
    folder(&FOLDERID_Downloads)
}

pub fn local_app_data() -> Option<PathBuf> {
    folder(&FOLDERID_LocalAppData)
}

pub fn start_menu() -> Vec<PathBuf> {
    [FOLDERID_Programs, FOLDERID_CommonPrograms].iter().filter_map(folder).collect()
}

/// Where people keep their files. The folders inside the profile are named too, because each can be moved elsewhere.
pub fn personal() -> Vec<PathBuf> {
    let ids = [
        FOLDERID_Desktop,
        FOLDERID_Documents,
        FOLDERID_Downloads,
        FOLDERID_Pictures,
        FOLDERID_Music,
        FOLDERID_Videos,
        FOLDERID_Profile,
    ];
    ids.iter().filter_map(folder).collect()
}
