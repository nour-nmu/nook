//! Master and per-app volume on the default output, through Core Audio. Nothing is kept between calls.
use nook_core::audio::{clamp_volume, group, session_id, Group, RawSession, MASTER};
use windows::core::{Interface, Result};
use windows::Win32::Foundation::S_OK;
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{
    eMultimedia, eRender, AudioSessionStateExpired, IAudioSessionControl2, IAudioSessionManager2, IMMDevice,
    IMMDeviceEnumerator, ISimpleAudioVolume, MMDeviceEnumerator,
};
use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL};

use super::process;

pub struct Mix {
    pub volume: f32,
    pub muted: bool,
    pub groups: Vec<Group>,
}

fn output() -> Result<IMMDevice> {
    // SAFETY: standard COM activation in the process MTA.
    unsafe {
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        devices.GetDefaultAudioEndpoint(eRender, eMultimedia)
    }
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
