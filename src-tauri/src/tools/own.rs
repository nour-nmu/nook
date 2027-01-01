//! The user's own wallpapers and cursors: one flat folder whose file names Nook chooses.
use std::fs;
use std::hash::{BuildHasher, RandomState};
use std::io::ErrorKind;
use std::path::Path;

use nook_core::assets;
use tauri::ipc::{InvokeBody, Request};
use tauri::AppHandle;

use crate::commands::{run, Reply};
use crate::log::{warn, OrWarn};
use crate::nook::of;
use crate::store::write_atomic;

/// Creates the folder and clears what an interrupted save left behind.
pub fn prepare(media: &Path) {
    let Some(files) = fs::create_dir_all(media).and_then(|()| fs::read_dir(media)).or_warn("media folder") else {
        return;
    };
    let unfinished = files.flatten().map(|f| f.path()).filter(|p| p.extension().is_some_and(|e| e == "tmp"));
    for file in unfinished {
        fs::remove_file(file).or_warn("media folder");
    }
}

/// The standard library seeds its hashers randomly, which is enough to never pick a name twice.
fn new_id() -> u128 {
    let half = || u128::from(RandomState::new().hash_one(crate::tools::now_ms()));
    half() << 64 | half()
}

/// Works on the request itself, because a copy of a long video would need its memory twice.
#[tauri::command(async)]
pub fn media_save(app: AppHandle, request: Request<'_>) -> Reply<String> {
    let InvokeBody::Raw(bytes) = request.body() else { return Err("The file did not arrive".into()) };
    let ext = request.headers().get("ext").and_then(|v| v.to_str().ok()).unwrap_or_default();
    let ext = assets::check(bytes, ext)?;
    let media = of(&app).tools.media_dir();
    let name = assets::file_name(new_id(), ext);
    let path = media.join(&name);
    fs::create_dir_all(&media).and_then(|()| write_atomic(&path, bytes)).map_err(|e| {
        warn("save media", &e);
        let _ = fs::remove_file(path.with_extension("tmp"));
        match e.kind() {
            ErrorKind::StorageFull => "The disk is full".to_owned(),
            _ => "The file could not be saved".to_owned(),
        }
    })?;
    Ok(name)
}

#[tauri::command]
pub async fn media_delete(app: AppHandle, name: String) -> Reply<()> {
    if assets::ext_of(&name).is_none() {
        return Err("This is not one of your files".into());
    }
    run(app, move |_, nook| match fs::remove_file(nook.tools.media_dir().join(name)) {
        Err(e) if e.kind() != ErrorKind::NotFound => {
            warn("delete media", &e);
            Err("The file is still in use".to_owned())
        }
        _ => Ok(()),
    })
    .await?
}

#[tauri::command(async)]
pub fn media_dir(app: AppHandle) -> String {
    of(&app).tools.media_dir().to_string_lossy().into_owned()
}
