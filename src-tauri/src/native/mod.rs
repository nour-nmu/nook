//! Everything that talks to Windows. Functions here log and degrade; they never panic on a failed OS call.
pub mod apps;
pub mod audio;
pub mod autostart;
pub mod com;
pub mod cursor;
pub mod desktop;
pub mod gamma;
pub mod guard;
pub mod icons;
pub mod input;
pub mod known;
pub mod media;
pub mod process;
pub mod registry;
pub mod surface;
pub mod taskbar;
pub mod window;
