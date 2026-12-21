//! Whether this machine is on its own power, and how much is left.
//!
//! Read from sysfs rather than through upower: it is three files, it needs no
//! daemon, and a desktop with no battery answers by having no directory —
//! which is the answer, not a failure.
//!
//! ⚠️ **Unverifiable where this was written.** WSL has no battery, so every
//! path below returns `Unknown` here. It is the maintainer's laptop that can
//! say whether the readings are right, and until then this is code that
//! compiles rather than code that is known to work.

use std::path::Path;

/// What the machine is running on.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Power {
    /// A cable. Nothing needs holding back.
    Mains,
    /// The battery, with its charge if it could be read.
    Battery { percent: Option<u8> },
    /// No battery directory, or nothing legible in it. A desktop answers this,
    /// and so does a laptop whose kernel names things unusually.
    ///
    /// Treated as mains everywhere: refusing to rotate because a reading could
    /// not be taken would be a worse failure than rotating on a machine that
    /// turns out to be unplugged.
    Unknown,
}

impl Power {
    /// Whether the rotation should hold, given what the user asked for.
    pub fn should_pause(self, pause_on_battery: bool) -> bool {
        pause_on_battery && matches!(self, Self::Battery { .. })
    }

    /// Whether the engine should stop, given the threshold the user set.
    ///
    /// A charge that could not be read never stops it. Going dark because a
    /// file was missing is the silent failure this project keeps finding.
    pub fn should_stop_engine(self, below: Option<u8>) -> bool {
        match (self, below) {
            (Self::Battery { percent: Some(now) }, Some(floor)) => now < floor,
            _ => false,
        }
    }
}

const SUPPLIES: &str = "/sys/class/power_supply";

/// Read the machine's power state.
pub fn read() -> Power {
    read_from(Path::new(SUPPLIES))
}

/// The same, against any tree — which is what makes it testable at all.
pub fn read_from(supplies: &Path) -> Power {
    let Ok(entries) = std::fs::read_dir(supplies) else {
        return Power::Unknown;
    };

    let mut battery: Option<(String, Option<u8>)> = None;

    for entry in entries.flatten() {
        let path = entry.path();
        let kind = slurp(&path.join("type"));

        match kind.as_deref() {
            // A mains adapter that is online settles it — a laptop plugged in
            // still has a battery, so the battery alone cannot answer.
            Some("Mains") => {
                if slurp(&path.join("online")).as_deref() == Some("1") {
                    return Power::Mains;
                }
            }
            Some("Battery") => {
                let status = slurp(&path.join("status")).unwrap_or_default();
                let percent = slurp(&path.join("capacity"))
                    .and_then(|text| text.parse::<u8>().ok())
                    .map(|value| value.min(100));
                battery = Some((status, percent));
            }
            _ => {}
        }
    }

    match battery {
        // "Discharging" is the only status that means the cable is out.
        // "Charging", "Full" and "Not charging" all mean it is in.
        Some((status, percent)) if status == "Discharging" => Power::Battery { percent },
        Some(_) => Power::Mains,
        None => Power::Unknown,
    }
}

fn slurp(path: &Path) -> Option<String> {
    std::fs::read_to_string(path)
        .ok()
        .map(|text| text.trim().to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Builds a sysfs tree, because the real one cannot be arranged to order.
    fn supplies(entries: &[(&str, &[(&str, &str)])]) -> tempfile::TempDir {
        let root = tempfile::tempdir().unwrap();
        for (name, files) in entries {
            let dir = root.path().join(name);
            std::fs::create_dir_all(&dir).unwrap();
            for (file, contents) in *files {
                std::fs::write(dir.join(file), contents).unwrap();
            }
        }
        root
    }

    #[test]
    fn a_desktop_has_no_battery_at_all() {
        let root = supplies(&[]);
        assert_eq!(read_from(root.path()), Power::Unknown);
    }

    #[test]
    fn a_missing_tree_is_unknown_rather_than_a_panic() {
        assert_eq!(read_from(Path::new("/nowhere/at/all")), Power::Unknown);
    }

    #[test]
    fn a_plugged_in_laptop_reads_as_mains_despite_having_a_battery() {
        // The trap: a laptop on a cable still has a battery directory, so
        // finding one is not the question — its status is.
        let root = supplies(&[
            ("AC", &[("type", "Mains"), ("online", "1")]),
            (
                "BAT0",
                &[
                    ("type", "Battery"),
                    ("status", "Charging"),
                    ("capacity", "64"),
                ],
            ),
        ]);
        assert_eq!(read_from(root.path()), Power::Mains);
    }

    #[test]
    fn an_unplugged_laptop_reports_its_charge() {
        let root = supplies(&[
            ("AC", &[("type", "Mains"), ("online", "0")]),
            (
                "BAT0",
                &[
                    ("type", "Battery"),
                    ("status", "Discharging"),
                    ("capacity", "17"),
                ],
            ),
        ]);
        assert_eq!(read_from(root.path()), Power::Battery { percent: Some(17) });
    }

    #[test]
    fn a_full_battery_on_a_cable_is_not_discharging() {
        // "Full" and "Not charging" both mean the cable is in — only
        // "Discharging" means it is out.
        let root = supplies(&[(
            "BAT0",
            &[("type", "Battery"), ("status", "Full"), ("capacity", "100")],
        )]);
        assert_eq!(read_from(root.path()), Power::Mains);
    }

    #[test]
    fn an_unreadable_charge_still_says_it_is_on_battery() {
        let root = supplies(&[("BAT0", &[("type", "Battery"), ("status", "Discharging")])]);
        assert_eq!(read_from(root.path()), Power::Battery { percent: None });
    }

    #[test]
    fn an_unknown_reading_never_holds_anything_back() {
        // Going dark because a file was missing is the silent failure this
        // project keeps finding. Unknown behaves like mains, on purpose.
        assert!(!Power::Unknown.should_pause(true));
        assert!(!Power::Unknown.should_stop_engine(Some(50)));
    }

    #[test]
    fn a_charge_that_could_not_be_read_never_stops_the_engine() {
        let on_battery = Power::Battery { percent: None };
        assert!(on_battery.should_pause(true));
        assert!(!on_battery.should_stop_engine(Some(50)));
    }

    #[test]
    fn the_engine_stops_only_below_the_floor() {
        let at = |percent| Power::Battery {
            percent: Some(percent),
        };
        assert!(at(19).should_stop_engine(Some(20)));
        assert!(!at(20).should_stop_engine(Some(20)));
        assert!(!at(5).should_stop_engine(None));
    }
}
