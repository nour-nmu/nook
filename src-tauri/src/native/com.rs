//! COM apartments.
//!
//! The process-wide MTA is kept alive from start to exit, so any thread that never initialised COM may use
//! free-threaded APIs (Core Audio, media sessions). Shell objects want an STA, which `sta` provides for one call.
use std::time::{Duration, Instant};

use windows::core::{Result, RuntimeType, HRESULT};
use windows::Win32::Foundation::ERROR_TIMEOUT;
use windows::Win32::System::Com::{
    CoIncrementMTAUsage, CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE,
};
use windows_future::{AsyncStatus, IAsyncOperation};

use crate::log::OrWarn;

const TIMEOUT: Duration = Duration::from_secs(3);

pub fn init() {
    // SAFETY: no preconditions. The returned cookie is dropped on purpose: the MTA lives as long as the process.
    unsafe { CoIncrementMTAUsage() }.or_warn("start COM");
}

/// Runs `f` with this thread in a single-threaded apartment. COM objects made in `f` must not outlive it.
pub fn sta<T>(f: impl FnOnce() -> T) -> T {
    struct Apartment;
    impl Drop for Apartment {
        fn drop(&mut self) {
            // SAFETY: balances the successful CoInitializeEx below on the same thread.
            unsafe { CoUninitialize() }
        }
    }
    // SAFETY: no preconditions. Failure means the thread already has another apartment, which still works.
    let entered = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) }.is_ok();
    let _apartment = entered.then_some(Apartment);
    f()
}

/// Waits with a limit, because the answer can come from another app, and apps hang.
pub fn wait<T: RuntimeType + 'static>(op: &IAsyncOperation<T>) -> Result<T> {
    let deadline = Instant::now() + TIMEOUT;
    while op.Status()? == AsyncStatus::Started {
        if Instant::now() > deadline {
            let _ = op.Cancel();
            return Err(HRESULT::from_win32(ERROR_TIMEOUT.0).into());
        }
        std::thread::sleep(Duration::from_millis(4));
    }
    op.GetResults()
}
