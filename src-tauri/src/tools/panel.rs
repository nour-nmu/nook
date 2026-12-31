//! Quick panel: brightness, warmth and battery.
use std::sync::Mutex;

use nook_core::panel::{unit, Panel};
use tauri::AppHandle;
use windows::core::{Error, Result, BSTR};
use windows::Win32::Foundation::E_FAIL;
use windows::Win32::System::Com::{
    CoCreateInstance, CoSetProxyBlanket, CLSCTX_INPROC_SERVER, EOAC_NONE, RPC_C_AUTHN_LEVEL_CALL,
    RPC_C_IMP_LEVEL_IMPERSONATE,
};
use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
use windows::Win32::System::Rpc::{RPC_C_AUTHN_WINNT, RPC_C_AUTHZ_NONE};
use windows::Win32::System::Variant::VARIANT;
use windows::Win32::System::Wmi::{
    IWbemClassObject, IWbemLocator, IWbemServices, WbemLocator, WBEM_FLAG_FORWARD_ONLY, WBEM_FLAG_RETURN_IMMEDIATELY,
    WBEM_FLAG_RETURN_WBEM_COMPLETE, WBEM_INFINITE,
};

use crate::commands::{run, Reply};
use crate::lock;
use crate::log::OrWarn;
use crate::native::guard;

/// A slider sends values faster than a display takes them, so only the latest waits.
#[derive(Default)]
pub struct Wanted {
    pub warmth: Mutex<f64>,
    brightness: Mutex<Option<f64>>,
    applying: Mutex<()>,
}

struct Wmi(IWbemServices);

impl Wmi {
    fn connect() -> Result<Self> {
        // SAFETY: standard WMI client start-up in the process MTA.
        unsafe {
            let locator: IWbemLocator = CoCreateInstance(&WbemLocator, None, CLSCTX_INPROC_SERVER)?;
            let none = BSTR::new();
            let services = locator.ConnectServer(&BSTR::from("root\\WMI"), &none, &none, &none, 0, &none, None)?;
            CoSetProxyBlanket(
                &services,
                RPC_C_AUTHN_WINNT,
                RPC_C_AUTHZ_NONE,
                None,
                RPC_C_AUTHN_LEVEL_CALL,
                RPC_C_IMP_LEVEL_IMPERSONATE,
                None,
                EOAC_NONE,
            )?;
            Ok(Wmi(services))
        }
    }

    /// First active instance. Displays without backlight control, which is most desktop monitors, have none.
    fn first(&self, class: &str) -> Result<IWbemClassObject> {
        let query = BSTR::from(format!("SELECT * FROM {class} WHERE Active = TRUE"));
        let mut found = [None];
        let mut count = 0;
        // SAFETY: `found` and `count` outlive the call.
        unsafe {
            let flags = WBEM_FLAG_FORWARD_ONLY | WBEM_FLAG_RETURN_IMMEDIATELY;
            self.0
                .ExecQuery(&BSTR::from("WQL"), &query, flags, None)?
                .Next(WBEM_INFINITE, &mut found, &mut count)
                .ok()?;
        }
        let [first] = found;
        first.ok_or_else(|| Error::from(E_FAIL))
    }
}

fn get(object: &IWbemClassObject, name: &str) -> Result<VARIANT> {
    let mut value = VARIANT::default();
    // SAFETY: `value` outlives the call.
    unsafe { object.Get(&windows::core::HSTRING::from(name), 0, &mut value, None, None)? };
    Ok(value)
}

fn read_brightness() -> Result<f64> {
    let current = get(&Wmi::connect()?.first("WmiMonitorBrightness")?, "CurrentBrightness")?;
    Ok(f64::from(i32::try_from(&current)?) / 100.0)
}

fn write_brightness(value: f64) -> Result<()> {
    const CLASS: &str = "WmiMonitorBrightnessMethods";
    let method = BSTR::from("WmiSetBrightness");
    let wmi = Wmi::connect()?;
    let path = BSTR::try_from(&get(&wmi.first(CLASS)?, "__PATH")?)?;
    let percent = (unit(value) * 100.0).round() as u8;
    // SAFETY: standard WMI method call; every out pointer outlives its call.
    unsafe {
        let mut class = None;
        wmi.0.GetObject(&BSTR::from(CLASS), WBEM_FLAG_RETURN_WBEM_COMPLETE, None, Some(&mut class), None)?;
        let class = class.ok_or_else(|| Error::from(E_FAIL))?;
        let (mut signature, mut out) = (None, None);
        class.GetMethod(&method, 0, &mut signature, &mut out)?;
        let input = signature.ok_or_else(|| Error::from(E_FAIL))?.SpawnInstance(0)?;
        input.Put(windows::core::w!("Timeout"), 0, &VARIANT::from(0i32), 0)?;
        input.Put(windows::core::w!("Brightness"), 0, &VARIANT::from(percent), 0)?;
        wmi.0.ExecMethod(&path, &method, WBEM_FLAG_RETURN_WBEM_COMPLETE, None, &input, None, None)
    }
}

/// Charge from 0 to 1, or None without a battery, and whether it is plugged in.
fn battery() -> (Option<f64>, bool) {
    const NO_BATTERY: u8 = 128;
    const UNKNOWN: u8 = 255;
    let mut s = SYSTEM_POWER_STATUS::default();
    // SAFETY: `s` outlives the call.
    if unsafe { GetSystemPowerStatus(&mut s) }.is_err() || s.BatteryFlag == UNKNOWN || s.BatteryFlag & NO_BATTERY != 0 {
        return (None, false);
    }
    let level = (s.BatteryLifePercent <= 100).then(|| f64::from(s.BatteryLifePercent) / 100.0);
    (level, s.ACLineStatus == 1)
}

#[tauri::command]
pub async fn panel_get(app: AppHandle) -> Reply<Panel> {
    run(app, |_, nook| {
        let (battery, charging) = battery();
        // An error here only means the display cannot be dimmed.
        Panel { brightness: read_brightness().ok(), warmth: *lock(&nook.tools.panel.warmth), battery, charging }
    })
    .await
}

#[tauri::command]
pub async fn panel_set(app: AppHandle, brightness: Option<f64>, warmth: Option<f64>) -> Reply<()> {
    run(app, move |_, nook| {
        let wanted = &nook.tools.panel;
        if let Some(value) = warmth {
            let mut warmth = lock(&wanted.warmth);
            *warmth = unit(value);
            guard::set_warmth(*warmth);
        }
        if let Some(value) = brightness {
            *lock(&wanted.brightness) = Some(value);
            let _applying = lock(&wanted.applying);
            let latest = lock(&wanted.brightness).take();
            if let Some(value) = latest {
                write_brightness(value).or_warn("brightness");
            }
        }
    })
    .await
}
