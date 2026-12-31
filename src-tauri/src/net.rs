//! Lyrics and weather. These two services are the only hosts Nook ever contacts.
use std::sync::OnceLock;
use std::time::Duration;

use nook_core::net::{self, Weather};
use ureq::tls::{RootCerts, TlsConfig, TlsProvider};
use ureq::{Agent, Error};

use crate::log::{warn, OrWarn};

const HOSTS: [&str; 3] = [net::LYRICS_HOST, net::PLACES_HOST, net::FORECAST_HOST];

fn agent() -> &'static Agent {
    static AGENT: OnceLock<Agent> = OnceLock::new();
    AGENT.get_or_init(|| {
        let tls = TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build();
        Agent::config_builder()
            .tls_config(tls)
            .https_only(true)
            // A redirect could lead to another host.
            .max_redirects(0)
            .timeout_global(Some(Duration::from_secs(12)))
            .timeout_connect(Some(Duration::from_secs(5)))
            .user_agent("Nook/0.1")
            .build()
            .into()
    })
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
