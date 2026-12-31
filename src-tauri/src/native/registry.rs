//! Reading the registry.
use windows::core::HSTRING;
use windows::Win32::Foundation::{ERROR_MORE_DATA, ERROR_SUCCESS};
use windows::Win32::System::Registry::{
    RegCloseKey, RegEnumKeyExW, RegGetValueW, RegOpenKeyExW, HKEY, KEY_READ, REG_SAM_FLAGS, RRF_RT_REG_DWORD,
    RRF_RT_REG_EXPAND_SZ, RRF_RT_REG_SZ,
};

pub struct Key(HKEY);

impl Drop for Key {
    fn drop(&mut self) {
        // SAFETY: the key was opened by `open` and is closed once.
        let _ = unsafe { RegCloseKey(self.0) };
    }
}

impl Key {
    pub fn open(parent: HKEY, path: &str, view: REG_SAM_FLAGS) -> Option<Self> {
        let mut key = HKEY::default();
        // SAFETY: `key` outlives the call.
        let result = unsafe { RegOpenKeyExW(parent, &HSTRING::from(path), None, KEY_READ | view, &mut key) };
        (result == ERROR_SUCCESS).then_some(Key(key))
    }

    pub fn children(&self) -> Vec<String> {
        let mut names = Vec::new();
        for index in 0.. {
            // Key names are at most 255 characters.
            let mut buf = [0u16; 256];
            let mut len = buf.len() as u32;
            let name = Some(windows::core::PWSTR(buf.as_mut_ptr()));
            // SAFETY: `len` is the capacity of `buf`.
            let result = unsafe { RegEnumKeyExW(self.0, index, name, &mut len, None, None, None, None) };
            if result == ERROR_MORE_DATA {
                continue;
            }
            if result != ERROR_SUCCESS {
                break;
            }
            names.push(String::from_utf16_lossy(&buf[..len as usize]));
        }
        names
    }

    /// A string value of a child key, with environment variables expanded.
    pub fn text(&self, child: &str, name: &str) -> Option<String> {
        let (child, name) = (HSTRING::from(child), HSTRING::from(name));
        let flags = RRF_RT_REG_SZ | RRF_RT_REG_EXPAND_SZ;
        let mut bytes = 0u32;
        // SAFETY: called for the size first, then with a buffer of that size. The result is NUL terminated.
        unsafe {
            RegGetValueW(self.0, &child, &name, flags, None, None, Some(&mut bytes)).ok().ok()?;
            let mut buf = vec![0u16; (bytes as usize).div_ceil(2)];
            let out = Some(buf.as_mut_ptr().cast());
            RegGetValueW(self.0, &child, &name, flags, None, out, Some(&mut bytes)).ok().ok()?;
            let len = buf.iter().position(|c| *c == 0).unwrap_or(buf.len());
            Some(String::from_utf16_lossy(&buf[..len]))
        }
    }

    pub fn number(&self, child: &str, name: &str) -> Option<u32> {
        let (child, name) = (HSTRING::from(child), HSTRING::from(name));
        let (mut value, mut bytes) = (0u32, 4u32);
        let out = Some((&raw mut value).cast());
        // SAFETY: the type filter guarantees four bytes.
        unsafe { RegGetValueW(self.0, &child, &name, RRF_RT_REG_DWORD, None, out, Some(&mut bytes)) }.ok().ok()?;
        Some(value)
    }
}
