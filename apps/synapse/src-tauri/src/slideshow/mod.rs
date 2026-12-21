//! A slideshow: a bank of images, a playlist drawn from it, and a timer.
//!
//! ⚠️ **A service, not a page.** The rotation has to keep running with the
//! window closed — the application already lives in the tray — so the timer,
//! the playlist and the conditions are state beside the groups rather than
//! signals inside an Angular component that dies when the tab is left.
//!
//! The parts, and why they are apart:
//!
//! - [`state`] — what a slideshow *is*. Pure: no clock, no disk, no device, so
//!   "what plays after this one" is a function a test can ask directly.
//! - [`store`] — where it is written down, in its own file.
//! - [`battery`] — whether this machine is on its own power.

pub mod battery;
pub mod service;
pub mod state;
pub mod store;
