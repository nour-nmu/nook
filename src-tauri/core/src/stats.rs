//! System load for the system widget.
use serde::Serialize;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    pub cpu: f64,
    pub memory: f64,
    pub uptime_ms: u64,
}

/// Turns the system's running totals into the load between two readings.
#[derive(Default)]
pub struct CpuMeter {
    idle: u64,
    total: u64,
    load: f64,
}

/// A tenth of a second of one core in the system's 100 ns units. Below that the numbers are mostly rounding.
const MIN_SPAN: u64 = 1_000_000;

impl CpuMeter {
    /// The first reading gives the average since the system started.
    pub fn read(&mut self, idle: u64, total: u64) -> f64 {
        let span = total.saturating_sub(self.total);
        if span >= MIN_SPAN {
            self.load = 1.0 - (idle.saturating_sub(self.idle) as f64 / span as f64).min(1.0);
            (self.idle, self.total) = (idle, total);
        }
        self.load
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn load_between_readings() {
        let mut m = CpuMeter::default();
        assert_eq!(m.read(75_000_000, 100_000_000), 0.25);
        assert_eq!(m.read(80_000_000, 110_000_000), 0.5);
        assert_eq!(m.read(80_000_000, 110_000_001), 0.5, "too soon to tell");
        assert_eq!(m.read(95_000_000, 120_000_000), 0.0, "never below zero");
        assert_eq!(m.read(0, 0), 0.0);
    }
}
