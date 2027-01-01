//! Load, memory and uptime.
use nook_core::stats::{CpuMeter, Stats};
use windows::core::Result;
use windows::Win32::Foundation::FILETIME;
use windows::Win32::System::SystemInformation::{GetTickCount64, GlobalMemoryStatusEx, MEMORYSTATUSEX};
use windows::Win32::System::Threading::GetSystemTimes;

fn ticks(t: FILETIME) -> u64 {
    u64::from(t.dwHighDateTime) << 32 | u64::from(t.dwLowDateTime)
}

pub fn stats(cpu: &mut CpuMeter) -> Result<Stats> {
    let [mut idle, mut kernel, mut user] = [FILETIME::default(); 3];
    let mut memory = MEMORYSTATUSEX { dwLength: size_of::<MEMORYSTATUSEX>() as u32, ..Default::default() };
    // SAFETY: the out pointers outlive the calls, and `memory` announces its size.
    let uptime_ms = unsafe {
        GetSystemTimes(Some(&mut idle), Some(&mut kernel), Some(&mut user))?;
        GlobalMemoryStatusEx(&mut memory)?;
        GetTickCount64()
    };
    Ok(Stats {
        // Kernel time includes idle time.
        cpu: cpu.read(ticks(idle), ticks(kernel) + ticks(user)),
        memory: f64::from(memory.dwMemoryLoad) / 100.0,
        uptime_ms,
    })
}
