//! Pixels to data URLs.
use base64::{engine::general_purpose::STANDARD, Engine};

/// Windows hands icons over as BGRA, usually premultiplied. Output is straight-alpha RGBA.
/// An image without any alpha is treated as opaque.
pub fn bgra_to_rgba(px: &mut [u8]) {
    let (px, _) = px.as_chunks_mut::<4>();
    let no_alpha = px.iter().all(|p| p[3] == 0);
    let premultiplied = px.iter().all(|p| p[0] <= p[3] && p[1] <= p[3] && p[2] <= p[3]);
    for p in px {
        p.swap(0, 2);
        if no_alpha {
            p[3] = 255;
        } else if premultiplied && p[3] != 0 {
            let a = u32::from(p[3]);
            for c in &mut p[..3] {
                *c = ((u32::from(*c) * 255 + a / 2) / a) as u8;
            }
        }
    }
}

pub fn data_url(mime: &str, bytes: &[u8]) -> String {
    format!("data:{mime};base64,{}", STANDARD.encode(bytes))
}

fn encode_png(width: u32, height: u32, rgba: &[u8]) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    let mut enc = png::Encoder::new(&mut out, width, height);
    enc.set_color(png::ColorType::Rgba);
    enc.set_depth(png::BitDepth::Eight);
    enc.set_compression(png::Compression::Fast);
    let mut writer = enc.write_header().ok()?;
    writer.write_image_data(rgba).ok()?;
    writer.finish().ok()?;
    Some(out)
}

pub fn png_data_url(width: u32, height: u32, rgba: &[u8]) -> Option<String> {
    encode_png(width, height, rgba).map(|png| data_url("image/png", &png))
}

/// Image type from its first bytes; players often report none or a wrong one.
pub fn sniff_mime(b: &[u8]) -> Option<&'static str> {
    match b {
        [0x89, b'P', b'N', b'G', ..] => Some("image/png"),
        [0xff, 0xd8, 0xff, ..] => Some("image/jpeg"),
        [b'G', b'I', b'F', b'8', ..] => Some("image/gif"),
        [b'B', b'M', ..] => Some("image/bmp"),
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => Some("image/webp"),
        _ => None,
    }
}

/// Straight RGBA pixels.
pub struct Picture {
    pub width: u32,
    pub height: u32,
    pub rgba: Vec<u8>,
}

const MAX_PIXELS: u64 = 64_000_000;

impl Picture {
    /// Reads the clipboard's CF_DIB: a bitmap header followed by 24 or 32 bit rows. Alpha is ignored because most
    /// programs leave it empty.
    pub fn from_dib(dib: &[u8]) -> Option<Self> {
        let u16_at = |at: usize| Some(u16::from_le_bytes(dib.get(at..at + 2)?.try_into().ok()?));
        let i32_at = |at: usize| Some(i32::from_le_bytes(dib.get(at..at + 4)?.try_into().ok()?));
        const BI_RGB: i32 = 0;
        const BI_BITFIELDS: i32 = 3;
        let header = usize::try_from(i32_at(0)?).ok().filter(|h| (40..=124).contains(h))?;
        let (width, height) = (i32_at(4)?, i32_at(8)?);
        let (bits, compression) = (u16_at(14)?, i32_at(16)?);
        let pixel = match bits {
            24 => 3,
            32 => 4,
            _ => return None,
        };
        let masks_after_header = match compression {
            BI_RGB => 0,
            BI_BITFIELDS if bits == 32 => {
                // Only the usual BGRA order. The masks sit at the same offset in every header version.
                if [i32_at(40)?, i32_at(44)?, i32_at(48)?] != [0xff_0000, 0xff00, 0xff] {
                    return None;
                }
                if header == 40 {
                    12
                } else {
                    0
                }
            }
            _ => return None,
        };
        let (w, h) = (u32::try_from(width).ok()?, height.unsigned_abs());
        if w == 0 || h == 0 || u64::from(w) * u64::from(h) > MAX_PIXELS {
            return None;
        }
        let stride = (w as usize * pixel).next_multiple_of(4);
        let rows = dib.get(header + masks_after_header..)?.get(..stride * h as usize)?;
        let mut rgba = Vec::with_capacity(w as usize * h as usize * 4);
        for y in 0..h as usize {
            // A positive height means the bottom row comes first.
            let row = if height > 0 { h as usize - 1 - y } else { y };
            for p in rows[row * stride..][..w as usize * pixel].chunks_exact(pixel) {
                rgba.extend([p[2], p[1], p[0], 255]);
            }
        }
        Some(Picture { width: w, height: h, rgba })
    }

    /// The same image as CF_DIB bytes.
    pub fn to_dib(&self) -> Vec<u8> {
        let mut dib = Vec::with_capacity(40 + self.rgba.len());
        for v in [40, self.width as i32, self.height as i32, 1 | 32 << 16, 0, self.rgba.len() as i32, 0, 0, 0, 0] {
            dib.extend(v.to_le_bytes());
        }
        for row in self.rgba.chunks_exact(self.width as usize * 4).rev() {
            for p in row.as_chunks::<4>().0 {
                dib.extend([p[2], p[1], p[0], p[3]]);
            }
        }
        dib
    }

    /// Averages pixels down so that neither side is longer than `max`.
    pub fn shrink(&self, max: u32) -> Picture {
        let factor = self.width.max(self.height).div_ceil(max.max(1)).max(1);
        let (width, height) = (self.width.div_ceil(factor), self.height.div_ceil(factor));
        let mut rgba = Vec::with_capacity((width * height * 4) as usize);
        for y in 0..height {
            for x in 0..width {
                let mut sum = [0u32; 4];
                let mut count = 0;
                for sy in y * factor..((y + 1) * factor).min(self.height) {
                    for sx in x * factor..((x + 1) * factor).min(self.width) {
                        let at = (sy as usize * self.width as usize + sx as usize) * 4;
                        sum.iter_mut().zip(&self.rgba[at..at + 4]).for_each(|(s, v)| *s += u32::from(*v));
                        count += 1;
                    }
                }
                rgba.extend(sum.map(|s| (s / count.max(1)) as u8));
            }
        }
        Picture { width, height, rgba }
    }

    /// Scales by averaging the area under each new pixel. Colours are weighted by their alpha, so transparent pixels
    /// do not bleed into the edges.
    pub fn resize(&self, width: u32, height: u32) -> Picture {
        let premultiplied = self.rgba.as_chunks::<4>().0.iter().map(|p| {
            let a = f32::from(p[3]);
            [f32::from(p[0]) * a, f32::from(p[1]) * a, f32::from(p[2]) * a, a]
        });
        let rows = average(&premultiplied.collect::<Vec<_>>(), self.width as usize, width as usize);
        // The first pass left the image on its side, so the same pass works on the columns and turns it back.
        let px = average(&rows, self.height as usize, height as usize);
        let straight = |p: &[f32; 4]| {
            let a = p[3];
            let c = |v: f32| if a > 0.0 { (v / a).round() as u8 } else { 0 };
            [c(p[0]), c(p[1]), c(p[2]), a.round() as u8]
        };
        Picture { width, height, rgba: px.iter().flat_map(straight).collect() }
    }

    /// Any PNG up to `max_side`.
    pub fn decode_png(bytes: &[u8], max_side: u32) -> Option<Self> {
        let mut decoder = png::Decoder::new(std::io::Cursor::new(bytes));
        decoder.set_transformations(png::Transformations::normalize_to_color8() | png::Transformations::ALPHA);
        let mut reader = decoder.read_info().ok()?;
        let (width, height) = reader.info().size();
        if width.max(height) > max_side {
            return None;
        }
        let mut px = vec![0; reader.output_buffer_size()?];
        let info = reader.next_frame(&mut px).ok()?;
        px.truncate(info.buffer_size());
        let rgba = match info.color_type {
            png::ColorType::Rgba => px,
            png::ColorType::GrayscaleAlpha => {
                px.as_chunks::<2>().0.iter().flat_map(|[v, a]| [*v, *v, *v, *a]).collect()
            }
            _ => return None,
        };
        Some(Picture { width, height, rgba })
    }

    pub fn to_png(&self) -> Option<Vec<u8>> {
        encode_png(self.width, self.height, &self.rgba)
    }

    /// Only for PNGs written by `to_png`.
    pub fn from_png(bytes: &[u8]) -> Option<Self> {
        let mut reader = png::Decoder::new(std::io::Cursor::new(bytes)).read_info().ok()?;
        let mut rgba = vec![0; reader.output_buffer_size()?];
        let info = reader.next_frame(&mut rgba).ok()?;
        (info.color_type == png::ColorType::Rgba).then_some(Picture { width: info.width, height: info.height, rgba })
    }
}

/// Resamples rows of `from` pixels to `to` pixels and returns the result transposed.
fn average(px: &[[f32; 4]], from: usize, to: usize) -> Vec<[f32; 4]> {
    let rows: Vec<_> = px.chunks_exact(from.max(1)).collect();
    let step = from as f32 / to as f32;
    let mut out = Vec::with_capacity(to * rows.len());
    for x in 0..to {
        let (start, end) = (x as f32 * step, (x + 1) as f32 * step);
        let covered: Vec<(usize, f32)> = (start as usize..(end.ceil() as usize).min(from))
            .map(|i| (i, ((end.min((i + 1) as f32) - start.max(i as f32)) / step).max(0.0)))
            .collect();
        for row in &rows {
            let mut sum = [0.0; 4];
            for (i, weight) in &covered {
                sum.iter_mut().zip(row[*i]).for_each(|(s, v)| *s += v * weight);
            }
            out.push(sum);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn alpha_handling() {
        let mut pre = vec![0, 64, 128, 128, 0, 0, 0, 0];
        bgra_to_rgba(&mut pre);
        assert_eq!(pre, [255, 128, 0, 128, 0, 0, 0, 0]);
        let mut straight = vec![10, 20, 200, 100];
        bgra_to_rgba(&mut straight);
        assert_eq!(straight, [200, 20, 10, 100]);
        let mut opaque = vec![1, 2, 3, 0];
        bgra_to_rgba(&mut opaque);
        assert_eq!(opaque, [3, 2, 1, 255]);
    }

    #[test]
    fn encodes_png() {
        let url = png_data_url(1, 1, &[1, 2, 3, 255]).unwrap();
        assert!(url.starts_with("data:image/png;base64,iVBOR"));
        assert_eq!(png_data_url(2, 2, &[0; 4]), None);
    }

    #[test]
    fn sniffs() {
        assert_eq!(sniff_mime(b"RIFF1234WEBPxx"), Some("image/webp"));
        assert_eq!(sniff_mime(&[0xff, 0xd8, 0xff, 0]), Some("image/jpeg"));
        assert_eq!(sniff_mime(b"<svg"), None);
    }

    fn picture() -> Picture {
        let rgba = (0..3 * 2 * 4).map(|i| if i % 4 == 3 { 255 } else { i as u8 * 9 }).collect();
        Picture { width: 3, height: 2, rgba }
    }

    #[test]
    fn dib_and_png_round_trip() {
        let p = picture();
        assert_eq!(Picture::from_dib(&p.to_dib()).unwrap().rgba, p.rgba);
        let png = Picture::from_png(&p.to_png().unwrap()).unwrap();
        assert_eq!((png.width, png.height, png.rgba), (3, 2, p.rgba));
    }

    #[test]
    fn dib_variants() {
        // 24 bit, 1x1, padded row, top row first.
        let mut dib = Vec::new();
        for v in [40i32, 1, -1, 1 | 24 << 16, 0, 0, 0, 0, 0, 0] {
            dib.extend(v.to_le_bytes());
        }
        dib.extend([1, 2, 3, 0]);
        assert_eq!(Picture::from_dib(&dib).unwrap().rgba, [3, 2, 1, 255]);
        assert!(Picture::from_dib(&dib[..42]).is_none(), "truncated");
        dib[14] = 8;
        assert!(Picture::from_dib(&dib).is_none(), "palette");
        assert!(Picture::from_dib(&[]).is_none());
        let mut huge = picture().to_dib();
        huge[4..8].copy_from_slice(&i32::MAX.to_le_bytes());
        assert!(Picture::from_dib(&huge).is_none());
    }

    #[test]
    fn shrinking() {
        let p = Picture { width: 4, height: 2, rgba: [[0, 0, 0, 255], [100, 100, 100, 255]].concat().repeat(4) };
        let s = p.shrink(2);
        assert_eq!((s.width, s.height, s.rgba), (2, 1, [50, 50, 50, 255].repeat(2)));
        assert_eq!(p.shrink(100).width, 4);
    }

    #[test]
    fn resize_averages_without_bleeding() {
        // Opaque white beside invisible black: the edge stays white and only its alpha drops.
        let p = Picture { width: 2, height: 2, rgba: [[255; 4], [0; 4], [255; 4], [0; 4]].concat() };
        assert_eq!(p.resize(1, 1).rgba, [255, 255, 255, 128]);
        let steps =
            Picture { width: 3, height: 1, rgba: [0u8, 90, 180].iter().flat_map(|v| [*v, *v, *v, 255]).collect() };
        let two = steps.resize(2, 1);
        assert_eq!((two.rgba[0], two.rgba[4], two.rgba[3]), (30, 150, 255));
        let same = picture().resize(3, 2);
        assert_eq!((same.rgba, same.width), (picture().rgba, 3));
        let big = picture().resize(9, 4);
        assert_eq!((big.rgba.len(), &big.rgba[..4]), (9 * 4 * 4, &picture().rgba[..4]));
        assert_eq!(big.rgba[big.rgba.len() - 4..], picture().rgba[20..]);
    }

    #[test]
    fn decodes_every_kind_of_png() {
        let encode = |color, depth, data: &[u8]| {
            let mut out = Vec::new();
            let mut e = png::Encoder::new(&mut out, 2, 1);
            e.set_color(color);
            e.set_depth(depth);
            if color == png::ColorType::Indexed {
                e.set_palette(vec![1, 2, 3, 4, 5, 6]);
                e.set_trns(vec![255, 0]);
            }
            e.write_header().unwrap().write_image_data(data).unwrap();
            Picture::decode_png(&out, 64).unwrap().rgba
        };
        use png::{BitDepth::*, ColorType::*};
        assert_eq!(encode(Rgba, Eight, &[1, 2, 3, 4, 5, 6, 7, 8]), [1, 2, 3, 4, 5, 6, 7, 8]);
        assert_eq!(encode(Rgb, Eight, &[1, 2, 3, 4, 5, 6]), [1, 2, 3, 255, 4, 5, 6, 255]);
        assert_eq!(encode(Grayscale, Eight, &[7, 9]), [7, 7, 7, 255, 9, 9, 9, 255]);
        assert_eq!(encode(GrayscaleAlpha, Eight, &[7, 1, 9, 2]), [7, 7, 7, 1, 9, 9, 9, 2]);
        assert_eq!(encode(Indexed, One, &[0b0100_0000]), [1, 2, 3, 255, 4, 5, 6, 0]);
        assert_eq!(encode(Grayscale, Sixteen, &[7, 0, 9, 0]), [7, 7, 7, 255, 9, 9, 9, 255]);
        assert!(Picture::decode_png(&picture().to_png().unwrap(), 2).is_none());
        assert!(Picture::decode_png(b"\x89PNG\r\n\x1a\n", 64).is_none());
    }
}
