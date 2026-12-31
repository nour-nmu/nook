//! Quick panel values.
use serde::Serialize;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Panel {
    pub brightness: Option<f64>,
    pub warmth: f64,
    pub battery: Option<f64>,
    pub charging: bool,
}

pub type Ramp = [[u16; 256]; 3];

/// Slider value, safe to use.
pub fn unit(v: f64) -> f64 {
    if v.is_finite() {
        v.clamp(0.0, 1.0)
    } else {
        0.0
    }
}

/// Gamma ramp that takes away blue and some green. Windows rejects ramps that go below about half of neutral, so the
/// warmest setting stays just above that.
pub fn warm_ramp(warmth: f64) -> Ramp {
    let w = unit(warmth);
    let gains = [1.0, 1.0 - 0.22 * w, 1.0 - 0.46 * w];
    gains.map(|gain| std::array::from_fn(|i| (i as f64 * 257.0 * gain).round() as u16))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ramp_is_neutral_at_zero_and_within_limits_at_one() {
        let neutral = warm_ramp(0.0);
        assert!(neutral.iter().all(|c| c[0] == 0 && c[255] == 65535 && c[128] == 128 * 257));
        let warm = warm_ramp(9.0);
        assert_eq!(warm[0], neutral[0]);
        assert!(warm[2][255] < warm[1][255]);
        for channel in &warm {
            assert!(channel.windows(2).all(|p| p[0] < p[1]));
            assert!(channel.iter().enumerate().all(|(i, v)| u32::from(*v) * 2 >= i as u32 * 257));
        }
        assert_eq!(unit(f64::NAN), 0.0);
    }
}
