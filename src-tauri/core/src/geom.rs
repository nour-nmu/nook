//! Pixel geometry, hit testing and the click-through rule.
use serde::{Deserialize, Serialize};

/// CSS px rectangle, relative to a webview.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// Physical screen px rectangle.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct PxRect {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

impl PxRect {
    pub fn width(&self) -> i32 {
        self.right - self.left
    }

    pub fn height(&self) -> i32 {
        self.bottom - self.top
    }

    pub fn covers(&self, other: &PxRect) -> bool {
        self.left <= other.left && self.top <= other.top && self.right >= other.right && self.bottom >= other.bottom
    }

    pub fn intersects(&self, other: &PxRect) -> bool {
        self.left < other.right && other.left < self.right && self.top < other.bottom && other.top < self.bottom
    }

    pub fn contains_center_of(&self, other: &PxRect) -> bool {
        let x = other.left + other.width() / 2;
        let y = other.top + other.height() / 2;
        x >= self.left && x < self.right && y >= self.top && y < self.bottom
    }
}

fn round1(v: f64) -> f64 {
    (v * 10.0).round() / 10.0
}

/// Screen px point to CSS px inside a window whose client area starts at `origin`.
pub fn point_to_css(point: (i32, i32), origin: (i32, i32), scale: f64) -> (f64, f64) {
    (round1(f64::from(point.0 - origin.0) / scale), round1(f64::from(point.1 - origin.1) / scale))
}

pub fn rect_to_css(r: &PxRect, origin: (i32, i32), scale: f64) -> Rect {
    let (x, y) = point_to_css((r.left, r.top), origin, scale);
    Rect { x, y, w: round1(f64::from(r.width()) / scale), h: round1(f64::from(r.height()) / scale) }
}

pub fn hits(rects: &[Rect], (x, y): (f64, f64)) -> bool {
    rects.iter().any(|r| x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h)
}

/// The state of the mouse buttons, as far as one window cares.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Press {
    None,
    /// Pressed on this window, or on one that nothing may be dropped from.
    Own,
    /// Pressed somewhere else while this window accepts drops: possibly files being dragged here.
    Foreign,
}

/// Whether a window should let clicks through. A held mouse button freezes the current setting so drags do not break,
/// except that a drag from elsewhere must be able to reach the rects, and to leave them again.
pub fn click_through(current: bool, over_rect: bool, press: Press) -> bool {
    match press {
        Press::Own => current,
        Press::None | Press::Foreign => !over_rect,
    }
}

/// A maximised window with a caption can also cover the monitor (auto-hidden taskbar) but is not full screen.
pub fn is_fullscreen(window: &PxRect, monitor: &PxRect, maximised: bool, captioned: bool) -> bool {
    window.covers(monitor) && !(maximised && captioned)
}

#[cfg(test)]
mod tests {
    use super::*;

    const MONITOR: PxRect = PxRect { left: 0, top: 0, right: 1920, bottom: 1080 };

    #[test]
    fn css_conversion_uses_origin_and_scale() {
        let r = PxRect { left: 150, top: 75, right: 450, bottom: 225 };
        assert_eq!(rect_to_css(&r, (0, 0), 1.5), Rect { x: 100.0, y: 50.0, w: 200.0, h: 100.0 });
        assert_eq!(point_to_css((-1910, 10), (-1920, 0), 2.0), (5.0, 5.0));
    }

    #[test]
    fn hit_edges_are_half_open() {
        let rects = [Rect { x: 10.0, y: 10.0, w: 20.0, h: 20.0 }];
        assert!(hits(&rects, (10.0, 10.0)));
        assert!(!hits(&rects, (30.0, 10.0)));
        assert!(!hits(&[], (0.0, 0.0)));
    }

    #[test]
    fn held_button_freezes_click_through() {
        assert!(!click_through(true, true, Press::None));
        assert!(click_through(false, false, Press::None));
        assert!(click_through(true, true, Press::Own));
        assert!(!click_through(false, false, Press::Own));
    }

    #[test]
    fn foreign_drags_reach_and_leave_the_rects() {
        assert!(!click_through(true, true, Press::Foreign));
        assert!(click_through(false, false, Press::Foreign));
    }

    #[test]
    fn fullscreen_is_not_maximised() {
        let max = PxRect { left: -8, top: -8, right: 1928, bottom: 1088 };
        assert!(is_fullscreen(&MONITOR, &MONITOR, false, false));
        assert!(is_fullscreen(&max, &MONITOR, true, false));
        assert!(!is_fullscreen(&max, &MONITOR, true, true));
        assert!(!is_fullscreen(&PxRect { bottom: 1040, ..MONITOR }, &MONITOR, false, false));
    }

    #[test]
    fn overlap_and_center() {
        let second = PxRect { left: 1920, top: 0, right: 3840, bottom: 1080 };
        assert!(!MONITOR.intersects(&second));
        assert!(!MONITOR.contains_center_of(&second));
        assert!(MONITOR.contains_center_of(&PxRect { left: 1800, top: 0, right: 2000, bottom: 100 }));
    }
}
