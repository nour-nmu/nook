//! The system's media session: what the volume flyout shows.
use std::sync::OnceLock;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use nook_core::image::{data_url, sniff_mime};
use nook_core::media::{ticks_to_unix_ms, Media, MediaAction};
use windows::core::{Interface, Result};
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Manager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
};
use windows::Storage::Streams::{DataReader, IRandomAccessStreamReference};
use windows_future::IAsyncOperation;

use super::com::wait;

const MAX_ART_BYTES: u64 = 8 * 1024 * 1024;
/// Players often publish the title before the matching cover, so it is read again for a while after a track change.
const ART_SETTLES: Duration = Duration::from_secs(4);

fn manager() -> Result<&'static Manager> {
    static MANAGER: OnceLock<Manager> = OnceLock::new();
    if let Some(m) = MANAGER.get() {
        return Ok(m);
    }
    let m = wait(&Manager::RequestAsync()?)?;
    Ok(MANAGER.get_or_init(|| m))
}

fn is_playing(s: &Session) -> bool {
    s.GetPlaybackInfo().and_then(|i| i.PlaybackStatus()).is_ok_and(|s| s == Status::Playing)
}

/// The system's pick, unless it is paused while something else plays.
fn session() -> Result<Option<Session>> {
    let manager = manager()?;
    let current = manager.GetCurrentSession().ok();
    if current.as_ref().is_some_and(is_playing) {
        return Ok(current);
    }
    Ok(manager.GetSessions()?.into_iter().find(is_playing).or(current))
}

pub fn control(action: MediaAction, position_ms: Option<i64>) -> Result<()> {
    let Some(s) = session()? else { return Ok(()) };
    let op = match action {
        MediaAction::Toggle => s.TryTogglePlayPauseAsync()?,
        MediaAction::Next => s.TrySkipNextAsync()?,
        MediaAction::Prev => s.TrySkipPreviousAsync()?,
        MediaAction::Seek => {
            s.TryChangePlaybackPositionAsync(position_ms.unwrap_or(0).max(0).saturating_mul(10_000))?
        }
    };
    wait(&op).map(|_| ())
}

fn read_art(thumbnail: &IRandomAccessStreamReference) -> Result<Option<String>> {
    let stream = wait(&thumbnail.OpenReadAsync()?)?;
    let size = stream.Size()?;
    if size == 0 || size > MAX_ART_BYTES {
        return Ok(None);
    }
    let reader = DataReader::CreateDataReader(&stream)?;
    let loaded = wait(&reader.LoadAsync(size as u32)?.cast::<IAsyncOperation<u32>>()?)?;
    let mut bytes = vec![0u8; loaded as usize];
    reader.ReadBytes(&mut bytes)?;
    Ok(sniff_mime(&bytes).map(|mime| data_url(mime, &bytes)))
}

/// Reads the current media repeatedly, fetching the cover only around track changes.
#[derive(Default)]
pub struct Reader {
    last: Option<Media>,
    track_since: Option<Instant>,
}

impl Reader {
    pub fn read(&mut self) -> Result<Option<Media>> {
        self.last = match session()? {
            Some(s) => self.read_session(&s)?,
            None => None,
        };
        Ok(self.last.clone())
    }

    fn read_session(&mut self, s: &Session) -> Result<Option<Media>> {
        let props = wait(&s.TryGetMediaPropertiesAsync()?)?;
        let (title, artist) = (props.Title()?.to_string(), props.Artist()?.to_string());
        if title.is_empty() && artist.is_empty() {
            return Ok(None);
        }
        let last = self.last.as_ref().filter(|m| m.title == title && m.artist == artist);
        if last.is_none() || self.track_since.is_none() {
            self.track_since = Some(Instant::now());
        }
        let settled = self.track_since.is_some_and(|t| t.elapsed() > ART_SETTLES);
        let art = match last {
            Some(m) if settled => m.art.clone(),
            _ => props.Thumbnail().and_then(|t| read_art(&t)).ok().flatten(),
        };

        let line = s.GetTimelineProperties()?;
        let duration_ms = ((line.EndTime()?.Duration - line.StartTime()?.Duration) / 10_000).max(0);
        let position_ms = (line.Position()?.Duration / 10_000).max(0);
        let at = ticks_to_unix_ms(line.LastUpdatedTime()?.UniversalTime)
            // Without a timestamp, an unchanged position is as old as when it was first seen.
            .or_else(|| last.filter(|m| m.position_ms == position_ms).map(|m| m.at))
            .unwrap_or_else(now_ms);
        Ok(Some(Media { title, artist, playing: is_playing(s), position_ms, duration_ms, at, art }))
    }
}

fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64)
}
