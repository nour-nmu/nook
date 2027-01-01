//! The user's own pictures, videos and cursors. Names and contents come from the UI and are not trusted.

pub const MAX_BYTES: usize = 400 << 20;
const ID_LEN: usize = 32;

/// Extension in canonical form.
pub fn known_ext(ext: &str) -> Option<&'static str> {
    ["png", "jpg", "webp", "gif", "mp4", "webm", "cur", "ani"].into_iter().find(|k| *k == ext)
}

pub fn file_name(id: u128, ext: &'static str) -> String {
    format!("{id:0ID_LEN$x}.{ext}")
}

/// Extension of a name that `file_name` could have made. Everything else is refused, paths above all.
pub fn ext_of(name: &str) -> Option<&'static str> {
    let (id, ext) = name.split_once('.')?;
    let ok = id.len() == ID_LEN && id.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'));
    known_ext(ext).filter(|_| ok)
}

fn u16_at(b: &[u8], at: usize) -> Option<usize> {
    Some(u16::from_le_bytes(b.get(at..at + 2)?.try_into().ok()?).into())
}

fn u32_at(b: &[u8], at: usize) -> Option<usize> {
    Some(u32::from_le_bytes(b.get(at..at.checked_add(4)?)?.try_into().ok()?) as usize)
}

/// A cursor whose images all lie inside the file.
fn is_cur(b: &[u8]) -> bool {
    let image = |i: usize| {
        let entry = 6 + i * 16;
        let (len, start) = (u32_at(b, entry + 8)?, u32_at(b, entry + 12)?);
        (len >= 40 && start.checked_add(len)? <= b.len()).then_some(())
    };
    b.starts_with(&[0, 0, 2, 0])
        && u16_at(b, 4).is_some_and(|n| (1..=64).contains(&n) && (0..n).all(|i| image(i).is_some()))
}

/// Chunks of a RIFF file or list. None when one reaches past the end.
fn chunks(mut b: &[u8]) -> Option<Vec<(&[u8], &[u8])>> {
    let mut all = Vec::new();
    while b.len() >= 8 {
        let len = u32_at(b, 4)?;
        all.push((&b[..4], b[8..].get(..len)?));
        b = b[8..].get(len.next_multiple_of(2)..).unwrap_or_default();
    }
    Some(all)
}

/// An animated cursor with one well-formed header and only sound frames. Windows itself parses these files, and its
/// parser has been attacked with malformed headers before.
fn is_ani(b: &[u8]) -> bool {
    const HEADER: usize = 36;
    let check = || {
        let body = b.strip_prefix(b"RIFF")?.get(4..)?.strip_prefix(b"ACON")?;
        let parts = chunks(body)?;
        let headers: Vec<_> = parts.iter().filter(|(id, _)| *id == b"anih").collect();
        let sound = |(id, data): &(&[u8], &[u8])| *id == b"icon" && is_cur(data);
        let frames = parts.iter().filter(|(id, _)| *id == b"LIST").find_map(|(_, l)| l.strip_prefix(b"fram"))?;
        let frames = chunks(frames)?;
        let ok = headers.len() == 1 && headers[0].1.len() == HEADER && u32_at(headers[0].1, 0) == Some(HEADER);
        (ok && !frames.is_empty() && frames.iter().all(sound)).then_some(())
    };
    check().is_some()
}

/// Brands of still pictures, sound and QuickTime that share the container of MP4.
fn is_mp4(b: &[u8]) -> bool {
    b.get(4..8) == Some(b"ftyp")
        && b.get(8..12).is_some_and(|brand| {
            !matches!(brand, b"avif" | b"avis" | b"heic" | b"heix" | b"hevc" | b"mif1" | b"msf1" | b"M4A " | b"qt  ")
        })
}

fn is_webm(b: &[u8]) -> bool {
    let head = &b[..b.len().min(64)];
    // Document type, one byte of length 4.
    head.starts_with(&[0x1a, 0x45, 0xdf, 0xa3]) && head.windows(7).any(|w| w == b"\x42\x82\x84webm")
}

/// Whether the bytes are what the extension says.
pub fn matches_ext(b: &[u8], ext: &str) -> bool {
    match ext {
        "png" => b.starts_with(b"\x89PNG\r\n\x1a\n") && b.get(12..16) == Some(b"IHDR"),
        "jpg" => b.starts_with(&[0xff, 0xd8, 0xff]),
        "gif" => b.starts_with(b"GIF87a") || b.starts_with(b"GIF89a"),
        "webp" => b.starts_with(b"RIFF") && b.get(8..12) == Some(b"WEBP"),
        "mp4" => is_mp4(b),
        "webm" => is_webm(b),
        "cur" => is_cur(b),
        "ani" => is_ani(b),
        _ => false,
    }
}

/// The extension to store the bytes under, or why not.
pub fn check(b: &[u8], ext: &str) -> Result<&'static str, String> {
    let ext = known_ext(ext).ok_or("This kind of file is not supported")?;
    if b.len() > MAX_BYTES {
        return Err("The file is larger than 400 MB".into());
    }
    if !matches_ext(b, ext) {
        return Err(format!("This is not a working {ext} file"));
    }
    Ok(ext)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cur() -> Vec<u8> {
        let mut b = vec![0, 0, 2, 0, 1, 0, 32, 32, 0, 0, 3, 0, 4, 0];
        b.extend(40u32.to_le_bytes());
        b.extend(22u32.to_le_bytes());
        b.extend([0; 40]);
        b
    }

    fn chunk(id: &[u8; 4], data: &[u8]) -> Vec<u8> {
        let mut c = id.to_vec();
        c.extend((data.len() as u32).to_le_bytes());
        c.extend(data);
        c.resize(c.len().next_multiple_of(2), 0);
        c
    }

    fn ani(header: usize, frame: &[u8]) -> Vec<u8> {
        let mut head = vec![0; header];
        head[0] = 36;
        let body =
            [b"ACON".to_vec(), chunk(b"anih", &head), chunk(b"LIST", &[b"fram", &chunk(b"icon", frame)[..]].concat())];
        chunk(b"RIFF", &body.concat())
    }

    #[test]
    fn names() {
        let name = file_name(0xab, "png");
        assert_eq!(name, "000000000000000000000000000000ab.png");
        assert_eq!(ext_of(&name), Some("png"));
        assert_eq!(ext_of(&file_name(u128::MAX, "ani")), Some("ani"));
        let id = &name[..32];
        let bad = ["", "a.png", "..\\state.json", "../x.png", "C:\\x.png", "con.png"].map(String::from);
        let made = ["exe", "PNG", "png.exe", "png:x", "png ", "png.", ""].map(|e| format!("{id}.{e}"));
        let moved = [format!("..\\{name}"), format!("{}A.png", &id[1..]), format!("{}/.png", &id[1..]), id.to_owned()];
        for name in bad.iter().chain(&made).chain(&moved) {
            assert_eq!(ext_of(name), None, "{name}");
        }
    }

    #[test]
    fn content_must_match() {
        let samples: [(&str, Vec<u8>); 8] = [
            ("png", b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR".to_vec()),
            ("jpg", vec![0xff, 0xd8, 0xff, 0xe0]),
            ("gif", b"GIF89a".to_vec()),
            ("webp", b"RIFF\x10\0\0\0WEBPVP8 ".to_vec()),
            ("mp4", b"\0\0\0\x20ftypisom".to_vec()),
            ("webm", b"\x1a\x45\xdf\xa3\x93\x42\x86\x81\x01\x42\x82\x84webm".to_vec()),
            ("cur", cur()),
            ("ani", ani(36, &cur())),
        ];
        for (ext, _) in &samples {
            for (real, bytes) in &samples {
                assert_eq!(check(bytes, ext).is_ok(), ext == real, "{real} sent as {ext}");
            }
        }
        for bad in ["exe", "svg", "PNG", "../png", ""] {
            assert!(check(&samples[0].1, bad).is_err());
        }
        assert!(!matches_ext(b"\0\0\0\x20ftypavif", "mp4"));
        assert!(!matches_ext(b"\x1a\x45\xdf\xa3\x42\x82\x88matroska", "webm"));
        assert!(!matches_ext(b"", "webm"));
    }

    #[test]
    fn damaged_cursors_are_refused() {
        let good = cur();
        assert!(!is_cur(&good[..good.len() - 1]), "image past the end");
        assert!(!is_cur(&[0, 0, 2, 0, 0, 0]), "no image");
        assert!(!is_cur(&[&[0, 0, 1, 0], &good[4..]].concat()), "an icon");
        let mut far = good.clone();
        far[18..22].copy_from_slice(&u32::MAX.to_le_bytes());
        assert!(!is_cur(&far));
        assert!(!is_ani(&ani(80, &good)), "oversized header");
        assert!(!is_ani(&ani(36, b"junk")));
        let whole = ani(36, &good);
        for len in 0..whole.len() {
            assert!(!is_ani(&whole[..len]), "cut at {len}");
        }
    }
}
