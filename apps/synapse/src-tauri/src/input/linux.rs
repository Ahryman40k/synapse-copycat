//! The Linux half: finding a Razer device's input nodes, telling which device
//! each belongs to, and reading key-down events from them.

use std::collections::HashSet;
use std::fs::File;
use std::io::{ErrorKind, Read};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use super::{keymap, record, set_status, wanted, InputState, InputStatus};

/// How often the nodes are looked for — a device plugged in is heard within
/// this, and an idle scan costs one directory listing.
const SCAN_EVERY: Duration = Duration::from_secs(2);

/// `struct input_event` on a 64-bit kernel: a 16-byte `timeval`, then type,
/// code and value.
#[cfg(target_pointer_width = "64")]
const EVENT_SIZE: usize = 24;
#[cfg(target_pointer_width = "32")]
const EVENT_SIZE: usize = 16;
const TIME_SIZE: usize = EVENT_SIZE - 8;

const EV_KEY: u16 = 1;
const KEY_DOWN: i32 = 1;

/// One input node and what it belongs to.
#[derive(Debug, Clone)]
struct Node {
    /// `/dev/input/eventN`.
    path: PathBuf,
    /// The OpenRazer serial — the participant id.
    participant: String,
    /// Bound to `razerkbd`: its keys have places on the matrix. Anything else
    /// — a mouse, its side buttons — lights the whole device.
    keyboard: bool,
}

pub fn start() {
    let spawned = std::thread::Builder::new()
        .name("input-scan".into())
        .spawn(scan);
    if let Err(error) = spawned {
        eprintln!("warn: presses will not be heard — {error}");
    }
}

fn scan() {
    let open: Arc<Mutex<HashSet<PathBuf>>> = Arc::default();

    loop {
        std::thread::sleep(SCAN_EVERY);

        if !wanted() {
            // The readers stop at their next event; nothing new is opened.
            let still_open = open.lock().map_or(0, |open| open.len());
            if still_open == 0 {
                set_status(InputStatus {
                    state: InputState::Idle,
                    devices: Vec::new(),
                });
            }
            continue;
        }

        let nodes = razer_nodes();
        let mut denied = false;
        for node in &nodes {
            let already = open.lock().is_ok_and(|open| open.contains(&node.path));
            if already {
                continue;
            }
            match File::open(&node.path) {
                Ok(file) => {
                    if let Ok(mut open) = open.lock() {
                        open.insert(node.path.clone());
                    }
                    let node = node.clone();
                    let open = Arc::clone(&open);
                    let _ = std::thread::Builder::new()
                        .name("input-read".into())
                        .spawn(move || read(file, &node, &open));
                }
                Err(error) if error.kind() == ErrorKind::PermissionDenied => denied = true,
                Err(_) => {}
            }
        }

        let reading: HashSet<PathBuf> = open.lock().map(|open| open.clone()).unwrap_or_default();
        let mut devices: Vec<String> = nodes
            .iter()
            .filter(|node| reading.contains(&node.path))
            .map(|node| node.participant.clone())
            .collect();
        devices.sort();
        devices.dedup();

        set_status(InputStatus {
            state: if !devices.is_empty() {
                InputState::Reading
            } else if denied {
                InputState::Denied
            } else {
                InputState::NoDevice
            },
            devices,
        });
    }
}

/// Read key-downs until the node goes away or nobody wants them any more.
fn read(mut file: File, node: &Node, open: &Mutex<HashSet<PathBuf>>) {
    let mut event = [0u8; EVENT_SIZE];
    while file.read_exact(&mut event).is_ok() {
        let kind = u16::from_ne_bytes([event[TIME_SIZE], event[TIME_SIZE + 1]]);
        let code = u16::from_ne_bytes([event[TIME_SIZE + 2], event[TIME_SIZE + 3]]);
        let value = i32::from_ne_bytes([
            event[TIME_SIZE + 4],
            event[TIME_SIZE + 5],
            event[TIME_SIZE + 6],
            event[TIME_SIZE + 7],
        ]);
        if kind != EV_KEY || value != KEY_DOWN {
            continue;
        }
        if !wanted() {
            break;
        }
        // The code becomes a place here and goes no further.
        if node.keyboard {
            // A key the board's map does not know — a media key — is not
            // a place to light; it is dropped rather than lighting everything.
            if let Some(at) = keymap::position(code) {
                record(&node.participant, Some(at));
            }
        } else {
            record(&node.participant, None);
        }
    }
    if let Ok(mut open) = open.lock() {
        open.remove(&node.path);
    }
}

/// Every Razer input node there is, with its device.
fn razer_nodes() -> Vec<Node> {
    let Ok(entries) = std::fs::read_dir("/dev/input/by-id") else {
        return Vec::new();
    };
    entries
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().to_string_lossy().to_string();
            let razer = name.contains("Razer") || name.contains("_1532");
            let input = name.ends_with("-event-kbd") || name.ends_with("-event-mouse");
            if !razer || !input {
                return None;
            }
            let path = std::fs::canonicalize(entry.path()).ok()?;
            let (participant, keyboard) = owner(&path)?;
            Some(Node {
                path,
                participant,
                keyboard,
            })
        })
        .collect()
}

/// The OpenRazer serial behind an event node, and whether it is a keyboard.
///
/// The node hangs off one USB interface; the OpenRazer driver publishes
/// `device_serial` on another interface of the same USB device. So: up from
/// the node's sysfs directory, and at each level look one interface down for
/// that file.
fn owner(event: &Path) -> Option<(String, bool)> {
    let name = event.file_name()?;
    let sysfs =
        std::fs::canonicalize(Path::new("/sys/class/input").join(name).join("device")).ok()?;

    for ancestor in sysfs.ancestors().take(6) {
        let Ok(children) = std::fs::read_dir(ancestor) else {
            continue;
        };
        for child in children.flatten() {
            let Ok(grandchildren) = std::fs::read_dir(child.path()) else {
                continue;
            };
            for interface in grandchildren.flatten() {
                let serial_file = interface.path().join("device_serial");
                let Ok(serial) = std::fs::read_to_string(&serial_file) else {
                    continue;
                };
                let serial = serial.trim().to_owned();
                if serial.is_empty() {
                    continue;
                }
                let keyboard = std::fs::read_link(interface.path().join("driver"))
                    .ok()
                    .and_then(|driver| driver.file_name().map(|n| n == "razerkbd"))
                    .unwrap_or(false);
                return Some((serial, keyboard));
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Against this machine's devices. `cargo test -- --ignored input_nodes`
    /// lists what would be read, and whose — nothing is opened.
    #[test]
    #[ignore = "reads this machine's /dev/input and /sys"]
    fn input_nodes_on_this_machine() {
        for node in razer_nodes() {
            println!(
                "{} → {} (keyboard: {})",
                node.path.display(),
                node.participant,
                node.keyboard
            );
        }
    }
}
