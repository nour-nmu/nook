//! The user's own mouse cursor.
use serde_json::Value;

use crate::assets;
use crate::image::Picture;

/// The `cursor` field of the state.
#[derive(Clone, Debug, PartialEq)]
pub struct Cursor {
    /// A name from the media folder.
    pub file: String,
    /// Side in px at 100% scaling.
    pub size: f64,
    /// Where clicks land, as a fraction of the picture. Only for png.
    pub hot: (f64, f64),
}

impl Cursor {
    pub fn read(v: &Value) -> Option<Self> {
        let number = |name: &str, min: f64, max: f64| v[name].as_f64().filter(|n| (min..=max).contains(n));
        let file = v["file"].as_str()?;
        let hot = match assets::ext_of(file)? {
            "png" => (number("hotX", 0.0, 1.0)?, number("hotY", 0.0, 1.0)?),
            "cur" | "ani" => (0.0, 0.0),
            _ => return None,
        };
        Some(Cursor { file: file.to_owned(), size: number("size", 16.0, 128.0)?, hot })
    }

    pub fn is_picture(&self) -> bool {
        self.file.ends_with(".png")
    }

    /// Side in physical px.
    pub fn pixels(&self, dpi: u32) -> u32 {
        (self.size * f64::from(dpi) / 96.0).round().clamp(16.0, 512.0) as u32
    }
}

pub struct Bitmap {
    pub size: u32,
    pub hotspot: (u32, u32),
    /// Straight-alpha BGRA, top row first.
    pub bgra: Vec<u8>,
}

/// The picture scaled into the top-left of a square, which is where an arrow keeps its tip.
pub fn draw(picture: &Picture, size: u32, hot: (f64, f64)) -> Bitmap {
    let scale = f64::from(size) / f64::from(picture.width.max(picture.height).max(1));
    let side = |n: u32| ((f64::from(n) * scale).round() as u32).clamp(1, size);
    let scaled = picture.resize(side(picture.width), side(picture.height));
    let mut bgra = vec![0; size as usize * size as usize * 4];
    let (row, line) = (size as usize * 4, scaled.width as usize * 4);
    for (to, from) in bgra.chunks_exact_mut(row).zip(scaled.rgba.chunks_exact(line)) {
        for (to, from) in to.as_chunks_mut::<4>().0.iter_mut().zip(from.as_chunks::<4>().0) {
            *to = [from[2], from[1], from[0], from[3]];
        }
    }
    let at = |fraction: f64, side: u32| ((fraction * f64::from(side)) as u32).min(side - 1);
    Bitmap { size, hotspot: (at(hot.0, scaled.width), at(hot.1, scaled.height)), bgra }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn only_the_documented_shape_counts() {
        let (png, ani) = (assets::file_name(7, "png"), assets::file_name(7, "ani"));
        let c = Cursor::read(&json!({"file": png, "size": 48, "hotX": 0.5, "hotY": 1, "shape": "paw"})).unwrap();
        assert_eq!(c, Cursor { file: png.clone(), size: 48.0, hot: (0.5, 1.0) });
        assert_eq!((c.pixels(96), c.pixels(144), c.is_picture()), (48, 72, true));
        assert!(!Cursor::read(&json!({"file": ani, "size": 32})).unwrap().is_picture());
        for bad in [
            json!("#ff80c0"),
            json!(null),
            json!({"file": png, "size": 48}),
            json!({"file": png, "size": 15, "hotX": 0, "hotY": 0}),
            json!({"file": png, "size": 129, "hotX": 0, "hotY": 0}),
            json!({"file": png, "size": 32, "hotX": -0.1, "hotY": 0}),
            json!({"file": "..\\x.png", "size": 32, "hotX": 0, "hotY": 0}),
            json!({"file": assets::file_name(7, "gif"), "size": 32, "hotX": 0, "hotY": 0}),
        ] {
            assert_eq!(Cursor::read(&bad), None, "{bad}");
        }
    }

    #[test]
    fn drawn_into_a_square() {
        let wide = Picture { width: 4, height: 2, rgba: [10, 20, 30, 255].repeat(8) };
        let b = draw(&wide, 32, (1.0, 0.5));
        assert_eq!((b.size, b.hotspot, b.bgra.len()), (32, (31, 8), 32 * 32 * 4));
        let at = |x: usize, y: usize| &b.bgra[(y * 32 + x) * 4..][..4];
        assert_eq!((at(0, 0), at(31, 15), at(0, 16)), (&[30, 20, 10, 255][..], &[30, 20, 10, 255][..], &[0; 4][..]));
        assert_eq!(draw(&wide, 16, (0.0, 0.0)).hotspot, (0, 0));
    }
}
