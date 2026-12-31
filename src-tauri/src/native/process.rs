//! Executable paths and descriptions.
use std::ffi::c_void;

use windows::core::{w, Owned, HSTRING, PCWSTR, PWSTR};
use windows::Win32::Storage::FileSystem::{GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW};
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};

pub fn path(pid: u32) -> Option<String> {
    if pid == 0 {
        return None;
    }
    let mut buf = [0u16; 1024];
    let mut len = buf.len() as u32;
    // SAFETY: the handle is owned and closed on drop, and `len` is the capacity of `buf`.
    unsafe {
        let process = Owned::new(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?);
        QueryFullProcessImageNameW(*process, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len).ok()?;
    }
    Some(String::from_utf16_lossy(buf.get(..len as usize)?))
}

/// FileDescription from the version resource, in the file's first language.
pub fn description(path: &str) -> Option<String> {
    let path = HSTRING::from(path);
    // SAFETY: `data` has the size Windows asked for and outlives every pointer read out of it.
    let data = unsafe {
        let size = GetFileVersionInfoSizeW(&path, None);
        let mut data = vec![0u8; size as usize];
        GetFileVersionInfoW(&path, None, size, data.as_mut_ptr().cast()).ok()?;
        data
    };
    let query = |key: PCWSTR| {
        let (mut ptr, mut len) = (std::ptr::null_mut::<c_void>(), 0u32);
        // SAFETY: `data` is a version resource; the result points into it.
        let found = unsafe { VerQueryValueW(data.as_ptr().cast(), key, &mut ptr, &mut len) }.as_bool();
        (found && !ptr.is_null() && len > 0).then_some((ptr.cast::<u16>(), len as usize))
    };
    let (lang, bytes) = query(w!("\\VarFileInfo\\Translation"))?;
    if bytes < 4 {
        return None;
    }
    // SAFETY: at least two u16 were returned. Strings report their length in characters, terminator included.
    unsafe {
        let key = format!(
            "\\StringFileInfo\\{:04x}{:04x}\\FileDescription",
            lang.read_unaligned(),
            lang.add(1).read_unaligned()
        );
        let (text, len) = query(PCWSTR(HSTRING::from(key).as_ptr()))?;
        let text = String::from_utf16_lossy(std::slice::from_raw_parts(text, len));
        Some(text.trim_end_matches('\0').to_owned())
    }
}
