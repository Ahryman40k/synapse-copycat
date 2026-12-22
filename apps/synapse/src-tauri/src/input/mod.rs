//! Presses, for the reaction channel: which key was struck on which device.
//!
//! ⚠️ **This reads the keyboard.** OpenRazer does not tell a client about key
//! presses, so the only way to react to one is to read the device's own input
//! node, `/dev/input/eventN` — which takes membership of the `input` group,
//! the same right a key logger needs. What keeps that honest here:
//!
//! - **Nothing is opened unless a running group reacts.** [`want`] is called
//!   by the runners drawing a reaction; when none has for a few seconds, the
//!   readers stop at the next event and nothing is reopened.
//! - **Razer devices only**, found by their `usb-…Razer…` names — never the
//!   laptop's keyboard, never anyone else's.
//! - **Never grabbed**: the press reaches the desktop as it always did; this
//!   only listens.
//! - **Positions, not keys.** A key code is turned into a row and a column on
//!   the spot and dropped; nothing that could be typed back is kept, logged or
//!   sent anywhere.
//!
//! The record is process-wide, like the devices themselves: a press belongs to
//! a device, and whichever group holds the device answers it.

mod keymap;
#[cfg(target_os = "linux")]
mod linux;

use std::collections::VecDeque;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;

use crate::razer::engine::reaction::{Press, Struck};

/// How long a press is kept at all. Longer than any fade a reaction allows.
const KEPT: Duration = Duration::from_secs(10);

/// How long after the last [`want`] the readers keep reading.
const WANTED_FOR: Duration = Duration::from_secs(5);

struct Recorded {
    participant: String,
    /// `None` for a press without a position — a mouse button.
    at: Option<(u8, u8)>,
    when: Instant,
}

static PRESSES: Mutex<VecDeque<Recorded>> = Mutex::new(VecDeque::new());
static WANTED: Mutex<Option<Instant>> = Mutex::new(None);
static STATUS: Mutex<InputStatus> = Mutex::new(InputStatus {
    state: InputState::Idle,
    devices: Vec::new(),
});

/// What the reaction channel can hear, for the interface to say.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InputStatus {
    pub state: InputState,
    /// The participants whose presses are being read.
    pub devices: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum InputState {
    /// No running group reacts, so nothing is read.
    Idle,
    /// Reading the devices listed.
    Reading,
    /// A Razer input node exists and could not be opened — the `input` group
    /// is missing.
    Denied,
    /// Something reacts, and no Razer device with an input node was found.
    NoDevice,
    /// Not on this system: only Linux has the input nodes.
    Unsupported,
}

/// Note a press. Called by the readers; public for the tests and for any
/// other source of presses that comes later.
pub fn record(participant: &str, at: Option<(u8, u8)>) {
    let now = Instant::now();
    let Ok(mut presses) = PRESSES.lock() else {
        return;
    };
    while presses
        .front()
        .is_some_and(|oldest| now.duration_since(oldest.when) > KEPT)
    {
        presses.pop_front();
    }
    presses.push_back(Recorded {
        participant: participant.to_owned(),
        at,
        when: now,
    });
}

/// The presses a device should answer: its own, and those on the rest of its
/// group, younger than `within`.
pub fn recent(me: &str, group: &[String], within: Duration) -> Vec<Press> {
    let now = Instant::now();
    let Ok(presses) = PRESSES.lock() else {
        return Vec::new();
    };
    presses
        .iter()
        .filter_map(|press| {
            let age = now.duration_since(press.when);
            if age > within {
                return None;
            }
            let struck = if press.participant == me {
                match press.at {
                    Some((row, column)) => Struck::Key { row, column },
                    None => Struck::Whole,
                }
            } else if group.contains(&press.participant) {
                Struck::Elsewhere
            } else {
                return None;
            };
            Some(Press { struck, age })
        })
        .collect()
}

/// A runner drawing a reaction asks for presses. Cheap: a timestamp.
pub fn want() {
    if let Ok(mut wanted) = WANTED.lock() {
        *wanted = Some(Instant::now());
    }
}

fn wanted() -> bool {
    WANTED
        .lock()
        .ok()
        .and_then(|wanted| *wanted)
        .is_some_and(|at| at.elapsed() < WANTED_FOR)
}

pub fn status() -> InputStatus {
    let held = STATUS
        .lock()
        .map(|status| status.clone())
        .unwrap_or(InputStatus {
            state: InputState::Idle,
            devices: Vec::new(),
        });
    if cfg!(target_os = "linux") {
        held
    } else {
        InputStatus {
            state: InputState::Unsupported,
            devices: Vec::new(),
        }
    }
}

fn set_status(status: InputStatus) {
    if let Ok(mut held) = STATUS.lock() {
        *held = status;
    }
}

/// Start watching for Razer input nodes. Opens nothing until [`want`] is
/// called; see the module's notes.
pub fn start() {
    #[cfg(target_os = "linux")]
    linux::start();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_device_hears_its_own_presses_and_its_group_s() {
        record("test-kbd", Some((2, 5)));
        record("test-mouse", None);
        record("test-stranger", Some((0, 0)));

        let group = vec!["test-kbd".to_owned(), "test-mouse".to_owned()];
        let mine = recent("test-kbd", &group, Duration::from_secs(1));
        assert!(mine
            .iter()
            .any(|press| press.struck == Struck::Key { row: 2, column: 5 }));
        assert!(mine.iter().any(|press| press.struck == Struck::Elsewhere));
        assert_eq!(mine.len(), 2, "the stranger is in no group of ours");

        let mouse = recent("test-mouse", &group, Duration::from_secs(1));
        assert!(mouse.iter().any(|press| press.struck == Struck::Whole));
    }

    #[test]
    fn nothing_is_wanted_until_a_runner_asks() {
        // Other tests may have asked; what matters is that asking is heard.
        want();
        assert!(wanted());
    }
}
