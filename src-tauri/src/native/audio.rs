//! Master and per-app volume on the default output, through Core Audio. Nothing is kept between calls.
use nook_core::audio::{clamp_volume, group, session_id, Device, Devices, Group, RawSession, MASTER};
use std::ffi::c_void;

use windows::core::{interface, IUnknown, IUnknown_Vtbl, Interface, Result, BSTR, GUID, HRESULT, HSTRING, PCWSTR};
use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
use windows::Win32::Foundation::{E_INVALIDARG, S_OK};
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{
    eCapture, eCommunications, eConsole, eMultimedia, eRender, AudioSessionStateActive, AudioSessionStateExpired,
    EDataFlow, ERole, IAudioSessionControl2, IAudioSessionManager2, IMMDevice, IMMDeviceEnumerator, ISimpleAudioVolume,
    MMDeviceEnumerator, DEVICE_STATE_ACTIVE,
};
use windows::Win32::System::Com::{CoCreateInstance, CoTaskMemFree, CLSCTX_ALL, STGM_READ};

use super::process;

pub struct Mix {
    pub volume: f32,
    pub muted: bool,
    pub groups: Vec<Group>,
}

fn enumerator() -> Result<IMMDeviceEnumerator> {
    // SAFETY: standard COM activation in the process MTA.
    unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) }
}

fn output() -> Result<IMMDevice> {
    // SAFETY: call on a live interface.
    unsafe { enumerator()?.GetDefaultAudioEndpoint(eRender, eMultimedia) }
}

fn plugged_in(all: &IMMDeviceEnumerator, flow: EDataFlow) -> Result<Vec<IMMDevice>> {
    // SAFETY: calls on live interfaces.
    unsafe {
        let list = all.EnumAudioEndpoints(flow, DEVICE_STATE_ACTIVE)?;
        (0..list.GetCount()?).map(|i| list.Item(i)).collect()
    }
}

fn id_of(device: &IMMDevice) -> Result<String> {
    // SAFETY: the returned string is NUL terminated and freed exactly once.
    unsafe {
        let raw = device.GetId()?;
        let id = raw.to_string();
        CoTaskMemFree(Some(raw.0.cast()));
        Ok(id?)
    }
}

/// Speakers and microphones that are plugged in.
pub fn devices() -> Result<Devices> {
    let all = enumerator()?;
    let list = |flow| -> Result<Vec<Device>> {
        // SAFETY: call on a live interface. Without any device there is no default either.
        let used = unsafe { all.GetDefaultAudioEndpoint(flow, eMultimedia) }.and_then(|d| id_of(&d)).ok();
        let name = |device: &IMMDevice| -> Result<String> {
            // SAFETY: calls on live interfaces.
            let value = unsafe { device.OpenPropertyStore(STGM_READ)?.GetValue(&PKEY_Device_FriendlyName)? };
            Ok(BSTR::try_from(&value)?.to_string())
        };
        let read = |d: IMMDevice| {
            let id = id_of(&d).ok()?;
            Some(Device { name: name(&d).ok()?, used: used.as_ref() == Some(&id), id })
        };
        Ok(plugged_in(&all, flow)?.into_iter().filter_map(read).collect())
    };
    Ok(Devices { outputs: list(eRender)?, inputs: list(eCapture)? })
}

/// What the sound settings of Windows use themselves. Undocumented, unchanged since Windows 7.
#[interface("f8679f50-850a-41cf-9c72-430f290290c8")]
unsafe trait IPolicyConfig: IUnknown {
    fn get_mix_format(&self, id: PCWSTR, format: *mut *mut c_void) -> HRESULT;
    fn get_device_format(&self, id: PCWSTR, default: i32, format: *mut *mut c_void) -> HRESULT;
    fn reset_device_format(&self, id: PCWSTR) -> HRESULT;
    fn set_device_format(&self, id: PCWSTR, endpoint: *mut c_void, mix: *mut c_void) -> HRESULT;
    fn get_processing_period(&self, id: PCWSTR, default: i32, usual: *mut i64, least: *mut i64) -> HRESULT;
    fn set_processing_period(&self, id: PCWSTR, period: *mut i64) -> HRESULT;
    fn get_share_mode(&self, id: PCWSTR, mode: *mut c_void) -> HRESULT;
    fn set_share_mode(&self, id: PCWSTR, mode: *mut c_void) -> HRESULT;
    fn get_property_value(&self, id: PCWSTR, store: i32, key: *const c_void, value: *mut c_void) -> HRESULT;
    fn set_property_value(&self, id: PCWSTR, store: i32, key: *const c_void, value: *mut c_void) -> HRESULT;
    fn set_default_endpoint(&self, id: PCWSTR, role: ERole) -> HRESULT;
}
const POLICY_CONFIG: GUID = GUID::from_u128(0x870af99c_171d_4f9e_af0d_e63df40c2bc9);

/// Makes it the device for everything, calls included, like choosing it in the taskbar.
pub fn use_device(id: &str) -> Result<()> {
    let known = devices()?;
    if !known.outputs.iter().chain(&known.inputs).any(|d| d.id == id) {
        return Err(E_INVALIDARG.into());
    }
    let id = HSTRING::from(id);
    // SAFETY: the interface has had this layout since Windows 7, and `id` outlives the calls.
    unsafe {
        let policy: IPolicyConfig = CoCreateInstance(&POLICY_CONFIG, None, CLSCTX_ALL)?;
        [eConsole, eMultimedia, eCommunications]
            .into_iter()
            .try_for_each(|role| policy.set_default_endpoint(PCWSTR(id.as_ptr()), role).ok())
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Use {
    Speaker,
    Microphone,
}

pub struct Heard<T> {
    pub devices: usize,
    pub list: Vec<(T, Use)>,
}

/// Which of the wanted programs play or record right now.
pub fn uses<T>(wanted: impl Fn(&str) -> Option<T>) -> Result<Heard<T>> {
    let all = enumerator()?;
    let mut heard = Heard { devices: 0, list: Vec::new() };
    for (flow, what) in [(eRender, Use::Speaker), (eCapture, Use::Microphone)] {
        for device in plugged_in(&all, flow)? {
            heard.devices += 1;
            // SAFETY: calls on live interfaces.
            unsafe {
                // A device can be unplugged at any moment, so one that fails is skipped.
                let manager = device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None);
                let Ok(list) = manager.and_then(|m| m.GetSessionEnumerator()) else { continue };
                for i in 0..list.GetCount().unwrap_or(0) {
                    let Ok(session) = list.GetSession(i).and_then(|s| s.cast::<IAudioSessionControl2>()) else {
                        continue;
                    };
                    if session.GetState().is_ok_and(|s| s == AudioSessionStateActive) {
                        let program = session.GetProcessId().ok().and_then(process::path);
                        heard.list.extend(program.and_then(|p| wanted(&p)).map(|found| (found, what)));
                    }
                }
            }
        }
    }
    Ok(heard)
}

/// Live sessions with the executable they belong to. The path is empty for system sounds.
fn sessions(device: &IMMDevice) -> Result<Vec<(String, ISimpleAudioVolume)>> {
    let mut found = Vec::new();
    // SAFETY: calls on interfaces obtained from the live device.
    unsafe {
        let list = device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None)?.GetSessionEnumerator()?;
        for i in 0..list.GetCount()? {
            // A session can end at any moment, so one that fails is skipped.
            let Ok(session) = list.GetSession(i).and_then(|s| s.cast::<IAudioSessionControl2>()) else { continue };
            if session.GetState().map_or(true, |s| s == AudioSessionStateExpired) {
                continue;
            }
            let path = if session.IsSystemSoundsSession() == S_OK {
                Some(String::new())
            } else {
                session.GetProcessId().ok().and_then(process::path)
            };
            if let (Some(path), Ok(volume)) = (path, session.cast()) {
                found.push((path, volume));
            }
        }
    }
    Ok(found)
}

pub fn read() -> Result<Mix> {
    let device = output()?;
    let mut raw = Vec::new();
    for (path, volume) in sessions(&device)? {
        // SAFETY: calls on a live interface.
        if let (Ok(level), Ok(muted)) = unsafe { (volume.GetMasterVolume(), volume.GetMute()) } {
            raw.push(RawSession { path, volume: level, muted: muted.as_bool() });
        }
    }
    // SAFETY: calls on a live interface.
    unsafe {
        let master: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None)?;
        let (volume, muted) = (master.GetMasterVolumeLevelScalar()?, master.GetMute()?.as_bool());
        Ok(Mix { volume, muted, groups: group(&raw) })
    }
}

pub fn set(id: &str, volume: f32, muted: bool) -> Result<()> {
    let volume = clamp_volume(volume);
    let device = output()?;
    // SAFETY: calls on live interfaces; the event context is optional.
    unsafe {
        if id == MASTER {
            let master: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None)?;
            master.SetMasterVolumeLevelScalar(volume, std::ptr::null())?;
            return master.SetMute(muted, std::ptr::null());
        }
        for (_, session) in sessions(&device)?.into_iter().filter(|(path, _)| session_id(path) == id) {
            session.SetMasterVolume(volume, std::ptr::null())?;
            session.SetMute(muted, std::ptr::null())?;
        }
    }
    Ok(())
}
