//! URLs and response parsing for the two services Nook talks to.
use serde::Serialize;
use serde_json::Value;

pub const LYRICS_HOST: &str = "https://lrclib.net";
pub const PLACES_HOST: &str = "https://geocoding-api.open-meteo.com";
pub const FORECAST_HOST: &str = "https://api.open-meteo.com";

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Weather {
    pub place: String,
    pub temp_c: f64,
    pub code: i64,
    pub days: Vec<Day>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Day {
    /// `YYYY-MM-DD` at that place.
    pub date: String,
    pub code: i64,
    pub min_c: f64,
    pub max_c: f64,
}

pub struct Place {
    pub name: String,
    pub lat: f64,
    pub lon: f64,
}

/// RFC 3986 percent encoding, with the input trimmed and capped.
fn encode(s: &str) -> String {
    s.trim()
        .chars()
        .take(200)
        .collect::<String>()
        .bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => char::from(b).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

pub fn lyrics_url(artist: &str, title: &str, duration_ms: i64) -> String {
    format!(
        "{LYRICS_HOST}/api/get?artist_name={}&track_name={}&duration={}",
        encode(artist),
        encode(title),
        (duration_ms.max(0) + 500) / 1000
    )
}

pub fn lyrics_search_url(artist: &str, title: &str) -> String {
    format!("{LYRICS_HOST}/api/search?artist_name={}&track_name={}", encode(artist), encode(title))
}

fn synced(v: &Value) -> Option<String> {
    v["syncedLyrics"].as_str().filter(|s| !s.trim().is_empty()).map(String::from)
}

pub fn parse_lyrics(body: &str) -> Option<String> {
    synced(&serde_json::from_str(body).ok()?)
}

/// The timed result closest in length, at most 5 s off when the length is known.
pub fn parse_lyrics_search(body: &str, duration_ms: i64) -> Option<String> {
    let want = duration_ms as f64 / 1000.0;
    let off =
        |v: &Value| if duration_ms > 0 { v["duration"].as_f64().map_or(f64::MAX, |d| (d - want).abs()) } else { 0.0 };
    let all: Vec<Value> = serde_json::from_str(body).ok()?;
    all.iter()
        .filter(|v| synced(v).is_some() && off(v) <= 5.0)
        .min_by(|a, b| off(a).total_cmp(&off(b)))
        .and_then(synced)
}

pub fn place_url(city: &str) -> String {
    format!("{PLACES_HOST}/v1/search?name={}&count=1&language=en&format=json", encode(city))
}

pub fn parse_place(body: &str) -> Option<Place> {
    let v: Value = serde_json::from_str(body).ok()?;
    let p = &v["results"][0];
    Some(Place { name: p["name"].as_str()?.to_owned(), lat: p["latitude"].as_f64()?, lon: p["longitude"].as_f64()? })
}

pub fn forecast_url(p: &Place) -> String {
    format!(
        "{FORECAST_HOST}/v1/forecast?latitude={}&longitude={}&current=temperature_2m,weather_code\
         &daily=weather_code,temperature_2m_min,temperature_2m_max&forecast_days=5&timezone=auto",
        p.lat, p.lon
    )
}

pub fn parse_forecast(body: &str, place: Place) -> Option<Weather> {
    let v: Value = serde_json::from_str(body).ok()?;
    let now = &v["current"];
    let daily = &v["daily"];
    let day = |(i, date): (usize, &Value)| {
        Some(Day {
            date: date.as_str()?.to_owned(),
            code: daily["weather_code"][i].as_i64()?,
            min_c: daily["temperature_2m_min"][i].as_f64()?,
            max_c: daily["temperature_2m_max"][i].as_f64()?,
        })
    };
    Some(Weather {
        place: place.name,
        temp_c: now["temperature_2m"].as_f64()?,
        code: now["weather_code"].as_i64()?,
        // A day with gaps is left out rather than losing the current weather.
        days: daily["time"].as_array().into_iter().flatten().enumerate().filter_map(day).collect(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn urls_are_encoded() {
        assert_eq!(
            lyrics_url(" AC/DC & co", "Où?", 201_600),
            "https://lrclib.net/api/get?artist_name=AC%2FDC%20%26%20co&track_name=O%C3%B9%3F&duration=202"
        );
        assert!(place_url("São Paulo").contains("name=S%C3%A3o%20Paulo&"));
        assert!(lyrics_search_url("a", &"x".repeat(900)).len() < 300);
    }

    #[test]
    fn lyrics() {
        assert_eq!(parse_lyrics(r#"{"syncedLyrics":"[00:01.00]hi"}"#).as_deref(), Some("[00:01.00]hi"));
        assert_eq!(parse_lyrics(r#"{"syncedLyrics":null,"plainLyrics":"x"}"#), None);
        let body = r#"[{"duration":100,"syncedLyrics":"far"},{"duration":203,"syncedLyrics":"ok"},{"duration":200,"syncedLyrics":null}]"#;
        assert_eq!(parse_lyrics_search(body, 200_000).as_deref(), Some("ok"));
        assert_eq!(parse_lyrics_search(body, 300_000), None);
        assert_eq!(parse_lyrics_search(body, 0).as_deref(), Some("far"));
        assert_eq!(parse_lyrics_search("oops", 0), None);
    }

    #[test]
    fn weather() {
        let p = parse_place(r#"{"results":[{"name":"Oslo","latitude":59.9,"longitude":10.7}]}"#).unwrap();
        assert!(forecast_url(&p).contains("latitude=59.9&longitude=10.7&"));
        assert!(forecast_url(&p).ends_with(
            "weather_code&daily=weather_code,temperature_2m_min,temperature_2m_max&forecast_days=5&timezone=auto"
        ));
        let body = r#"{"current":{"temperature_2m":-3.5,"weather_code":71},"daily":{"time":["2027-01-01","2027-01-02"],
            "weather_code":[71,3],"temperature_2m_min":[-8,null],"temperature_2m_max":[-1.5,0]}}"#;
        let w = parse_forecast(body, p).unwrap();
        assert_eq!(
            serde_json::to_value(w).unwrap(),
            serde_json::json!({"place": "Oslo", "tempC": -3.5, "code": 71,
                "days": [{"date": "2027-01-01", "code": 71, "minC": -8.0, "maxC": -1.5}]})
        );
        assert!(parse_place(r#"{"generationtime_ms":0.5}"#).is_none());
    }
}
