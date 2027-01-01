//! Lyrics, weather and updates. These services are the only hosts Nook ever contacts.
use std::io::Read;
use std::sync::OnceLock;
use std::time::Duration;

use nook_core::net::{self, Weather};
use ureq::tls::{RootCerts, TlsConfig, TlsProvider};
use ureq::{Agent, Error};

use crate::log::{warn, OrWarn};

const HOSTS: [&str; 3] = [net::LYRICS_HOST, net::PLACES_HOST, net::FORECAST_HOST];

/// How long an installer may take on a slow line.
const DOWNLOAD_TIME: Duration = Duration::from_secs(20 * 60);

fn build(https_only: bool, redirects: u32, time: Duration) -> Agent {
    let tls = TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build();
    Agent::config_builder()
        .tls_config(tls)
        .https_only(https_only)
        .max_redirects(redirects)
        .timeout_global(Some(time))
        .timeout_connect(Some(Duration::from_secs(5)))
        .user_agent(concat!("Nook/", env!("CARGO_PKG_VERSION")))
        .build()
        .into()
}

fn agent() -> &'static Agent {
    static AGENT: OnceLock<Agent> = OnceLock::new();
    // A redirect could lead to another host.
    AGENT.get_or_init(|| build(true, 0, Duration::from_secs(12)))
}

/// What GitHub says about the newest release. Plain http is only ever used by the Windows test, on this PC.
pub fn release(url: &str) -> Result<String, Error> {
    build(url.starts_with("https:"), 3, Duration::from_secs(15)).get(url).call()?.body_mut().read_to_string()
}

/// GitHub redirects to its file storage. The caller checks the fingerprint, so the host does not matter.
pub fn installer(url: &str) -> Result<impl Read, Error> {
    Ok(build(url.starts_with("https:"), 5, DOWNLOAD_TIME).get(url).call()?.into_body().into_reader())
}

fn fetch(url: &str) -> Result<String, Error> {
    let allowed = HOSTS.iter().any(|h| url.strip_prefix(h).is_some_and(|rest| rest.starts_with('/')));
    if !allowed {
        return Err(Error::HostNotFound);
    }
    agent().get(url).call()?.body_mut().read_to_string()
}

pub fn lyrics(artist: &str, title: &str, duration_ms: i64) -> Option<String> {
    if title.trim().is_empty() {
        return None;
    }
    match fetch(&net::lyrics_url(artist, title, duration_ms)) {
        Ok(body) => {
            if let Some(lrc) = net::parse_lyrics(&body) {
                return Some(lrc);
            }
        }
        Err(Error::StatusCode(404)) => {}
        Err(e) => {
            warn("lyrics", e);
            return None;
        }
    }
    let body = fetch(&net::lyrics_search_url(artist, title)).or_warn("lyrics search")?;
    net::parse_lyrics_search(&body, duration_ms)
}

pub fn weather(city: &str) -> Option<Weather> {
    if city.trim().is_empty() {
        return None;
    }
    let place = net::parse_place(&fetch(&net::place_url(city)).or_warn("find city")?)?;
    let body = fetch(&net::forecast_url(&place)).or_warn("weather")?;
    net::parse_forecast(&body, place)
}
