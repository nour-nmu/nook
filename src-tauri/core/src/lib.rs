//! Platform independent logic: everything here is unit tested on any OS. Most of it is pure; `junk`, `usage` and
//! `search` also walk folders, with nothing but `std::fs`.
pub mod apps;
pub mod assets;
pub mod audio;
pub mod calls;
pub mod clips;
pub mod cursor;
pub mod docs;
pub mod fullscreen;
pub mod geom;
pub mod image;
pub mod installed;
pub mod junk;
pub mod media;
pub mod net;
pub mod panel;
pub mod search;
pub mod siteguard;
pub mod state;
pub mod stats;
pub mod update;
pub mod usage;
pub mod ytdlp;
