//! Whether another program's full-screen window should hide the overlay. Nook's own windows never count, and neither
//! does anything that could follow from showing or hiding them: otherwise hiding the overlay would change the answer.
use std::collections::VecDeque;

use crate::geom::PxRect;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Role {
    /// Belongs to Nook.
    Own,
    /// The desktop itself, icons included.
    Desktop,
    /// Taskbars, Start, Alt+Tab.
    Shell,
    /// Drawn over other windows by a program without being a window to work in.
    Helper,
    Normal,
}

/// What decides the role of a window.
#[derive(Clone, Copy, Debug, Default)]
pub struct Traits<'a> {
    pub own: bool,
    pub class: &'a str,
    pub tool: bool,
    pub no_activate: bool,
    pub click_through: bool,
    /// Layered with anything but full opacity.
    pub see_through: bool,
}

impl Role {
    pub fn of(t: Traits) -> Role {
        match t.class {
            _ if t.own => Role::Own,
            "Progman" | "WorkerW" => Role::Desktop,
            "Shell_TrayWnd"
            | "Shell_SecondaryTrayWnd"
            | "XamlExplorerHostIslandWindow"
            | "Windows.UI.Core.CoreWindow" => Role::Shell,
            _ if t.tool || t.no_activate || t.click_through || t.see_through => Role::Helper,
            _ => Role::Normal,
        }
    }
}

/// A visible top-level window.
#[derive(Clone, Copy, Debug)]
pub struct Seen {
    pub id: isize,
    pub role: Role,
    pub rect: PxRect,
    /// Minimised or cloaked.
    pub hidden: bool,
    pub topmost: bool,
    pub maximised: bool,
    /// Has a caption or a resizable border.
    pub framed: bool,
    /// Passes the taskbar's choice of windows.
    pub app: bool,
}

impl Seen {
    /// A maximised window can also cover the monitor, when the taskbar hides itself or was replaced.
    fn fills(&self, monitor: &PxRect) -> bool {
        self.role == Role::Normal && !self.hidden && self.rect.covers(monitor) && !(self.maximised && self.framed)
    }
}

/// The windows in front of the desktop. Win+D can raise it above windows that still count as visible.
pub fn in_sight<'a>(seen: &'a [Seen], monitor: &'a PxRect) -> impl Iterator<Item = &'a Seen> {
    seen.iter().take_while(|w| w.role != Role::Desktop || w.hidden || !w.rect.covers(monitor))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Event {
    /// The overlay hides for this window.
    Hides(isize),
    /// The answer kept changing, so the overlay stays shown for a while.
    Unsteady,
}

/// A new answer has to hold this long.
const SETTLE_MS: u64 = 200;
const MAX_FLIPS: usize = 4;
const FLIP_WINDOW_MS: u64 = 5_000;
const TRUCE_MS: u64 = 60_000;

/// Remembers the last decision that was based on another program's window.
#[derive(Default)]
pub struct Watch {
    filler: Option<isize>,
    active: bool,
    differs_since: Option<u64>,
    flips: VecDeque<u64>,
    truce_until: Option<u64>,
}

impl Watch {
    /// True while a full-screen app is in front on `monitor`.
    pub fn active(&self) -> bool {
        self.active
    }

    /// `seen` lists the visible windows front to back. Returns what is worth a line in the log.
    pub fn step(&mut self, now: u64, monitor: &PxRect, foreground: isize, seen: &[Seen]) -> Option<Event> {
        self.filler = self.find(monitor, foreground, seen);
        if let Some(until) = self.truce_until {
            if now < until {
                return None;
            }
            self.truce_until = None;
            self.differs_since = None;
        }
        if self.filler.is_some() == self.active {
            self.differs_since = None;
            return None;
        }
        if now.saturating_sub(*self.differs_since.get_or_insert(now)) < SETTLE_MS {
            return None;
        }
        self.differs_since = None;
        self.flips.retain(|t| now.saturating_sub(*t) < FLIP_WINDOW_MS);
        self.flips.push_back(now);
        if self.flips.len() > MAX_FLIPS {
            self.flips.clear();
            self.active = false;
            self.truce_until = Some(now + TRUCE_MS);
            return Some(Event::Unsteady);
        }
        self.active = !self.active;
        self.filler.map(Event::Hides)
    }

    fn find(&self, monitor: &PxRect, foreground: isize, seen: &[Seen]) -> Option<isize> {
        let mut in_sight = in_sight(seen, monitor);
        match seen.iter().find(|w| w.id == foreground && w.role == Role::Normal && !w.hidden) {
            Some(w) if monitor.contains_center_of(&w.rect) => w.fills(monitor).then_some(w.id),
            // The user works on another monitor: the front-most app on this one decides. A small window that floats on
            // top of everything, such as picture in picture, does not end a full-screen app.
            Some(_) => in_sight
                .filter(|w| w.role == Role::Normal && !w.hidden && monitor.contains_center_of(&w.rect))
                .filter(|w| w.app || self.filler == Some(w.id))
                .find(|w| !w.topmost || w.fills(monitor))
                .filter(|w| w.fills(monitor))
                .map(|w| w.id),
            // Nothing, the shell, a helper or Nook itself has the focus, which says nothing new.
            None => self.filler.filter(|id| in_sight.any(|w| w.id == *id && w.fills(monitor))),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MONITOR: PxRect = PxRect { left: 0, top: 0, right: 1920, bottom: 1080 };
    const SECOND: PxRect = PxRect { left: 1920, top: 0, right: 3840, bottom: 1080 };
    const SMALL: PxRect = PxRect { left: 300, top: 200, right: 1300, bottom: 900 };
    const OVERLAY: isize = 1;
    const MAIN: isize = 2;
    const WIDGETS: isize = 3;
    const PROGMAN: isize = 4;
    const NVIDIA: isize = 5;
    const GAME: isize = 6;
    const NOTE: isize = 7;
    const STEP: u64 = 100;

    fn window(id: isize, role: Role, rect: PxRect) -> Seen {
        let app = role == Role::Normal;
        Seen { id, role, rect, hidden: false, topmost: false, maximised: false, framed: false, app }
    }
    fn overlay() -> Seen {
        Seen { topmost: true, ..window(OVERLAY, Role::Own, MONITOR) }
    }
    fn progman() -> Seen {
        window(PROGMAN, Role::Desktop, PxRect { right: 3840, ..MONITOR })
    }
    fn game() -> Seen {
        window(GAME, Role::Normal, MONITOR)
    }
    fn note() -> Seen {
        window(NOTE, Role::Normal, SMALL)
    }

    /// Long enough for any answer to settle.
    fn settle(watch: &mut Watch, from: u64, foreground: isize, seen: &[Seen]) -> bool {
        for i in 0..5 {
            watch.step(from + i * STEP, &MONITOR, foreground, seen);
        }
        watch.active()
    }
    fn answer(foreground: isize, seen: &[Seen]) -> bool {
        settle(&mut Watch::default(), 0, foreground, seen)
    }

    #[test]
    fn roles() {
        let t = Traits { class: "Chrome_WidgetWin_1", ..Default::default() };
        assert_eq!(Role::of(t), Role::Normal);
        assert_eq!(Role::of(Traits { own: true, class: "Progman", ..t }), Role::Own);
        assert_eq!(Role::of(Traits { class: "WorkerW", ..t }), Role::Desktop);
        assert_eq!(Role::of(Traits { class: "Shell_TrayWnd", no_activate: true, ..t }), Role::Shell);
        for helper in [
            Traits { tool: true, ..t },
            Traits { no_activate: true, ..t },
            Traits { click_through: true, ..t },
            Traits { see_through: true, ..t },
        ] {
            assert_eq!(Role::of(helper), Role::Helper);
        }
    }

    #[test]
    fn a_full_screen_app_hides_and_a_maximised_one_does_not() {
        assert!(answer(GAME, &[overlay(), game(), progman()]));
        let past_edges = PxRect { left: -8, top: -8, right: 1928, bottom: 1088 };
        let maximised = Seen { rect: past_edges, maximised: true, framed: true, ..game() };
        assert!(!answer(GAME, &[maximised]));
        assert!(answer(GAME, &[Seen { framed: false, ..maximised }]), "some players maximise without a frame");
        assert!(!answer(GAME, &[Seen { rect: PxRect { bottom: 1040, ..MONITOR }, ..game() }]));
        assert!(!answer(GAME, &[Seen { rect: SECOND, ..game() }]));
        assert!(!answer(GAME, &[Seen { hidden: true, ..game() }]));
        assert!(!answer(NOTE, &[note(), game()]), "a window opened over the game");
    }

    #[test]
    fn helpers_and_own_windows_never_hide() {
        for role in [Role::Own, Role::Helper, Role::Shell, Role::Desktop] {
            let w = Seen { app: true, ..window(9, role, MONITOR) };
            let other = window(NOTE, Role::Normal, SECOND);
            for foreground in [9, 0, PROGMAN, NOTE] {
                assert!(!answer(foreground, &[w, other, progman()]), "{role:?} with {foreground} in front");
            }
        }
    }

    #[test]
    fn a_game_behind_an_idle_desktop_is_not_looked_for() {
        // Never seen in front, so the shell or nothing having the focus is no reason to scan.
        for foreground in [0, PROGMAN, OVERLAY] {
            assert!(!answer(foreground, &[game(), progman()]));
        }
    }

    #[test]
    fn work_on_the_second_monitor_keeps_the_game_covered() {
        let elsewhere = window(NOTE, Role::Normal, SECOND);
        assert!(answer(NOTE, &[overlay(), elsewhere, game(), progman()]));
        let float = Seen { topmost: true, ..window(9, Role::Normal, SMALL) };
        assert!(answer(NOTE, &[float, elsewhere, game()]));
        assert!(!answer(NOTE, &[elsewhere, Seen { id: 9, ..note() }, game()]));
        assert!(!answer(NOTE, &[elsewhere, progman(), game()]), "behind the desktop");
        assert!(!answer(NOTE, &[elsewhere, Seen { app: false, ..game() }]), "an unnamed full-screen layer");
    }

    #[test]
    fn a_neutral_foreground_keeps_the_last_answer_while_it_is_true() {
        for foreground in [0, OVERLAY, WIDGETS, NVIDIA, PROGMAN] {
            let mut watch = Watch::default();
            let layers = [overlay(), window(NVIDIA, Role::Helper, MONITOR), window(WIDGETS, Role::Own, MONITOR)];
            let with = |rest: &[Seen]| [&layers, rest].concat();
            assert!(settle(&mut watch, 0, GAME, &with(&[game(), progman()])));
            assert!(settle(&mut watch, 1_000, foreground, &with(&[game(), progman()])));
            assert!(!settle(&mut watch, 2_000, foreground, &with(&[progman(), game()])), "Win+D");
            assert!(settle(&mut watch, 10_000, GAME, &with(&[game(), progman()])));
            assert!(!settle(&mut watch, 11_000, foreground, &with(&[progman()])), "closed");
        }
    }

    #[test]
    fn short_changes_do_not_count() {
        let mut watch = Watch::default();
        for i in 0..100 {
            let foreground = if i % 2 == 0 { GAME } else { NOTE };
            assert_eq!(watch.step(i * STEP, &MONITOR, foreground, &[game(), note()]), None);
        }
        assert!(!watch.active());
    }

    #[test]
    fn constant_flipping_ends_in_a_truce() {
        let mut watch = Watch::default();
        let mut events = Vec::new();
        let mut at = 0;
        let mut run = |watch: &mut Watch, until: u64| {
            while at < until {
                let foreground = if at / 500 % 2 == 0 { GAME } else { NOTE };
                events.extend(watch.step(at, &MONITOR, foreground, &[game(), note()]).map(|e| (at, e)));
                at += STEP;
            }
            events.len()
        };
        run(&mut watch, 4_000);
        assert!(!watch.active());
        let before = run(&mut watch, 60_000);
        assert!(!watch.active());
        assert_eq!(before, run(&mut watch, 62_000), "silent during the truce");
        assert_eq!(events.iter().filter(|(_, e)| *e == Event::Unsteady).count(), 1);
        assert_eq!(events[0].1, Event::Hides(GAME));
        assert!(settle(&mut watch, 70_000, GAME, &[game()]), "works again afterwards");
    }

    /// Windows as it may react to the overlay: shown, it takes the focus; hidden, the focus goes to `next`.
    fn blinks(next: isize, mut fullscreen: impl FnMut(u64, isize, &[Seen]) -> bool) -> usize {
        let rest = [
            Seen { topmost: true, app: true, ..window(NVIDIA, Role::Helper, MONITOR) },
            window(MAIN, Role::Own, SMALL),
            note(),
            window(WIDGETS, Role::Own, MONITOR),
            progman(),
        ];
        let (mut shown, mut blinks) = (true, 0);
        for i in 0..200 {
            let seen: Vec<Seen> = shown.then(overlay).into_iter().chain(rest).collect();
            let hide = fullscreen(i * STEP, if shown { OVERLAY } else { next }, &seen);
            blinks += usize::from(hide == shown);
            shown = !hide;
        }
        blinks
    }

    #[test]
    fn hiding_the_overlay_cannot_feed_back() {
        for next in [0, MAIN, NOTE, WIDGETS, PROGMAN, NVIDIA] {
            let mut watch = Watch::default();
            let count = blinks(next, |now, foreground, seen| {
                watch.step(now, &MONITOR, foreground, seen);
                watch.active()
            });
            assert_eq!(count, 0, "focus moves to {next}");
        }
        // The same world with the rule of version 0.1.0, which took any monitor-sized foreground window for an app.
        let old = |_, foreground: isize, seen: &[Seen]| {
            seen.iter().any(|w| w.id == foreground && w.role != Role::Desktop && w.rect.covers(&MONITOR))
        };
        assert_eq!(blinks(MAIN, old), 200);
    }
}
