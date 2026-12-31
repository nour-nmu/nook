//! JSON documents for notes, boards and the like: one file each.
use std::fs;
use std::io::ErrorKind;

use nook_core::docs::file_name;
use serde::Serialize;
use serde_json::Value;
use tauri::AppHandle;

use crate::commands::{run, Reply};
use crate::lock;
use crate::log::{warn, OrWarn};
use crate::nook::emit;
use crate::store::write_atomic;

#[derive(Clone, Serialize)]
struct Changed<'a> {
    name: &'a str,
    value: &'a Value,
}

#[tauri::command]
pub async fn doc_get(app: AppHandle, name: String) -> Reply<Option<Value>> {
    let file = file_name(&name).ok_or("unknown document")?;
    run(app, move |_, nook| {
        let _files = lock(&nook.tools.docs);
        let path = nook.tools.data_dir.join("docs").join(file);
        let bytes = match fs::read(&path) {
            Err(e) if e.kind() == ErrorKind::NotFound => return None,
            other => other.or_warn("read document")?,
        };
        serde_json::from_slice(&bytes)
            .inspect_err(|e| {
                // The next save would overwrite it, so keep what is there.
                warn("damaged document set aside", e);
                let _ = fs::rename(&path, path.with_extension("damaged.json"));
            })
            .ok()
    })
    .await
}

/// Unlike other commands this one reports a failed write, so the UI can keep the user's text.
#[tauri::command]
pub async fn doc_put(app: AppHandle, name: String, value: Value) -> Reply<()> {
    let file = file_name(&name).ok_or("unknown document")?;
    run(app, move |app, nook| {
        let _files = lock(&nook.tools.docs);
        let dir = nook.tools.data_dir.join("docs");
        let bytes = serde_json::to_vec(&value).map_err(|e| e.to_string())?;
        fs::create_dir_all(&dir).and_then(|()| write_atomic(&dir.join(file), &bytes)).map_err(|e| {
            warn("save document", &e);
            e.to_string()
        })?;
        emit(app, "doc", Changed { name: &name, value: &value });
        Ok(())
    })
    .await?
}
