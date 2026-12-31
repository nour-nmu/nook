//! Mouse state and synthetic input.
use windows::Win32::Foundation::POINT;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, INPUT_MOUSE, KEYBDINPUT, KEYBD_EVENT_FLAGS,
    KEYEVENTF_KEYUP, VIRTUAL_KEY, VK_CONTROL, VK_LBUTTON, VK_LWIN, VK_MBUTTON, VK_MENU, VK_RBUTTON, VK_RWIN, VK_SHIFT,
};
use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

/// None while another desktop, such as a UAC prompt, has the input.
pub fn cursor() -> Option<(i32, i32)> {
    let mut p = POINT::default();
    // SAFETY: `p` outlives the call.
    unsafe { GetCursorPos(&mut p) }.ok()?;
    Some((p.x, p.y))
}

pub fn button_down() -> bool {
    [VK_LBUTTON, VK_RBUTTON, VK_MBUTTON].iter().any(is_down)
}

fn is_down(key: &VIRTUAL_KEY) -> bool {
    // SAFETY: no preconditions. The sign bit means held right now.
    unsafe { GetAsyncKeyState(i32::from(key.0)) < 0 }
}

fn send(inputs: &[INPUT]) {
    // SAFETY: the slice and struct size describe valid INPUT values.
    if unsafe { SendInput(inputs, size_of::<INPUT>() as i32) } as usize != inputs.len() {
        crate::log::warn("send input", "blocked");
    }
}

/// An empty mouse event makes this the process with the latest input, which is what lets it change the foreground.
pub fn claim_foreground() {
    send(&[INPUT { r#type: INPUT_MOUSE, ..Default::default() }]);
}

/// Presses the keys in order and releases them in reverse.
pub fn chord(keys: &[VIRTUAL_KEY]) {
    let key = |k: &VIRTUAL_KEY, flags: KEYBD_EVENT_FLAGS| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: *k, dwFlags: flags, ..Default::default() } },
    };
    let down = keys.iter().map(|k| key(k, KEYBD_EVENT_FLAGS(0)));
    let up = keys.iter().rev().map(|k| key(k, KEYEVENTF_KEYUP));
    send(&down.chain(up).collect::<Vec<_>>());
}

/// A held modifier would turn our shortcut into a different one.
pub fn modifier_down() -> bool {
    [VK_SHIFT, VK_CONTROL, VK_MENU, VK_LWIN, VK_RWIN].iter().any(is_down)
}
