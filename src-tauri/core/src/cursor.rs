//! The heart cursor, drawn at any size.

pub struct Bitmap {
    pub size: u32,
    /// The tip of the heart, which is where clicks land.
    pub hotspot: u32,
    /// Straight-alpha BGRA, top row first.
    pub bgra: Vec<u8>,
}

/// Unit heart, `y` up, tip at (0, -1).
fn in_heart(x: f32, y: f32) -> bool {
    let a = x * x + y * y - 1.0;
    a * a * a - x * x * y * y * y <= 0.0
}

/// A heart tilted so its tip points up-left like an arrow, with a white outline so it reads on any background.
pub fn heart(size: u32, [r, g, b]: [u8; 3]) -> Bitmap {
    const SAMPLES: u32 = 4;
    const DIAGONAL: f32 = std::f32::consts::FRAC_1_SQRT_2;
    let px = size as f32;
    let outline = px / 20.0;
    let tip = outline * 1.4;
    let unit = px * 0.33;
    let inside = |x: f32, y: f32| {
        let (x, y) = (x - tip, y - tip);
        in_heart((x - y) * DIAGONAL / unit, (x + y) * DIAGONAL / unit - 1.0)
    };
    let ring: Vec<(f32, f32)> = (0..12)
        .map(|i| (i as f32 * std::f32::consts::TAU / 12.0).sin_cos())
        .map(|(s, c)| (c * outline, s * outline))
        .collect();

    let mut bgra = Vec::with_capacity((size * size * 4) as usize);
    for py in 0..size {
        for px in 0..size {
            let (mut fill, mut edge) = (0u32, 0u32);
            for i in 0..SAMPLES * SAMPLES {
                let x = px as f32 + ((i % SAMPLES) as f32 + 0.5) / SAMPLES as f32;
                let y = py as f32 + ((i / SAMPLES) as f32 + 0.5) / SAMPLES as f32;
                if inside(x, y) {
                    fill += 1;
                } else if ring.iter().any(|(dx, dy)| inside(x + dx, y + dy)) {
                    edge += 1;
                }
            }
            let covered = fill + edge;
            let mix = |c: u8| ((u32::from(c) * fill + 255 * edge) / covered.max(1)) as u8;
            bgra.extend([mix(b), mix(g), mix(r), (covered * 255 / (SAMPLES * SAMPLES)) as u8]);
        }
    }
    Bitmap { size, hotspot: tip.round() as u32, bgra }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn heart_is_filled_outlined_and_fits() {
        for size in [32, 48, 64, 96] {
            let h = heart(size, [255, 0, 128]);
            let at = |x: u32, y: u32| &h.bgra[((y * size + x) * 4) as usize..][..4];
            assert_eq!(h.bgra.len(), (size * size * 4) as usize);
            assert_eq!(at(size * 2 / 5, size * 2 / 5), [128, 0, 255, 255], "body");
            assert_eq!(at(size - 1, size - 1)[3], 0, "far corner is clear");
            for i in 0..size {
                assert_eq!(at(size - 1, i)[3] | at(i, size - 1)[3], 0, "not clipped at {size}");
            }
            assert!(at(h.hotspot, h.hotspot)[3] > 0, "hotspot is on the heart");
        }
    }
}
