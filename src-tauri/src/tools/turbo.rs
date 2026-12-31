//! Turbo: the High performance power plan while it is on. The plan from before is kept in a file until it is back.
use std::fs;
use std::path::Path;

use windows::core::{Result, GUID};
use windows::Win32::Foundation::{LocalFree, HLOCAL};
use windows::Win32::System::Power::{PowerGetActiveScheme, PowerSetActiveScheme};

use crate::log::OrWarn;
use crate::store::write_atomic;

const FILE: &str = "power-plan";
const HIGH_PERFORMANCE: GUID = GUID::from_u128(0x8c5e7fda_e8bf_4a96_9a85_a6e23a8c635c);

fn active() -> Result<GUID> {
    let mut plan = std::ptr::null_mut();
    // SAFETY: on success `plan` points to a GUID that we free once.
    unsafe {
        PowerGetActiveScheme(None, &mut plan).ok()?;
        let guid = *plan;
        LocalFree(Some(HLOCAL(plan.cast())));
        Ok(guid)
    }
}

fn activate(plan: &GUID) -> Result<()> {
    // SAFETY: `plan` outlives the call.
    unsafe { PowerSetActiveScheme(None, Some(plan)) }.ok()
}

pub fn set(data_dir: &Path, on: bool) {
    if !on {
        return restore(data_dir);
    }
    let Some(before) = active().or_warn("read power plan") else { return };
    // Already there by the user's own choice: nothing to change or to undo.
    if before == HIGH_PERFORMANCE {
        return;
    }
    let recorded = write_atomic(&data_dir.join(FILE), format!("{:032x}", before.to_u128()).as_bytes());
    if recorded.or_warn("remember power plan").is_some() && activate(&HIGH_PERFORMANCE).or_warn("turbo").is_none() {
        // Laptops with modern standby have no such plan.
        let _ = fs::remove_file(data_dir.join(FILE));
    }
}

/// Puts the remembered plan back, unless the user has picked another one since. Also called at every start.
pub fn restore(data_dir: &Path) {
    let file = data_dir.join(FILE);
    let Ok(text) = fs::read_to_string(&file) else { return };
    let changed_since = active().is_ok_and(|now| now != HIGH_PERFORMANCE);
    if let Ok(before) = u128::from_str_radix(text.trim(), 16) {
        if !changed_since && activate(&GUID::from_u128(before)).or_warn("restore power plan").is_none() {
            return;
        }
    }
    fs::remove_file(file).or_warn("forget power plan");
}
