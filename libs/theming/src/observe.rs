//! After the decision, the proof — did the owner really follow?
//!
//! A strategy that delegates says *who* turns the wallpaper into colours. That
//! is a belief built from settings. This module checks it the only way that
//! does not trust anyone's word: the owner's colour files must have changed
//! after Moodlight set the wallpaper.
//!
//! Two ways it can fail, told apart because the cure differs:
//!
//! - **Bypassed** — the wallpaper was set by another tool than the owner's,
//!   which the owner never sees (DMS follows the pictures *it* draws). Known
//!   at once, without waiting.
//! - **Not followed** — set through the owner, and nothing changed in time:
//!   its theme is not what its settings said, or it is broken.
//!
//! The pure parts (`bypassed`, `changed`) take everything as arguments; only
//! [`watch`] touches the file system and the clock.

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

/// What would show that the owner followed — given by the strategy.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Evidence {
    /// Who is expected to follow.
    pub owner: String,
    /// The wallpaper setter the owner sees — by its name as the setters
    /// report it. A picture set by any other is invisible to the owner.
    pub through: String,
    /// Files the owner rewrites when it follows. Any one changing is enough.
    pub files: Vec<PathBuf>,
}

/// What was seen after the last wallpaper Moodlight set.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum Observation {
    /// The owner rewrote its colours this long after the wallpaper.
    #[serde(rename_all = "camelCase")]
    Followed {
        owner: String,
        file: PathBuf,
        after_ms: u64,
    },
    /// Set through the owner, and nothing changed within the wait.
    #[serde(rename_all = "camelCase")]
    NotFollowed { owner: String, waited_ms: u64 },
    /// Set by another tool, which the owner does not see.
    #[serde(rename_all = "camelCase")]
    Bypassed {
        owner: String,
        setter: String,
        through: String,
    },
}

/// How long an owner gets. DMS took three seconds on the bench (matugen on a
/// large picture); ten leaves room for a slower machine without making a
/// broken owner look alive for long.
pub const WAIT: Duration = Duration::from_secs(10);

const POLL: Duration = Duration::from_millis(250);

/// `Bypassed` when the setter that acted is not the one the owner sees.
pub fn bypassed(evidence: &Evidence, setter: &str) -> Option<Observation> {
    (setter != evidence.through).then(|| Observation::Bypassed {
        owner: evidence.owner.clone(),
        setter: setter.to_owned(),
        through: evidence.through.clone(),
    })
}

/// The first evidence file modified after `since`, and how long after.
pub fn changed(
    evidence: &Evidence,
    since: SystemTime,
    modified: &dyn Fn(&Path) -> Option<SystemTime>,
) -> Option<(PathBuf, Duration)> {
    evidence.files.iter().find_map(|file| {
        let at = modified(file)?;
        let after = at.duration_since(since).ok()?;
        Some((file.clone(), after))
    })
}

/// Watch the evidence after a wallpaper set by `setter` at `since`, for at
/// most `wait`. Blocks: run it off the async workers.
pub fn watch(evidence: &Evidence, setter: &str, since: SystemTime, wait: Duration) -> Observation {
    if let Some(bypassed) = bypassed(evidence, setter) {
        return bypassed;
    }
    let modified = |file: &Path| {
        std::fs::metadata(file)
            .and_then(|meta| meta.modified())
            .ok()
    };
    let deadline = std::time::Instant::now() + wait;
    loop {
        if let Some((file, after)) = changed(evidence, since, &modified) {
            return Observation::Followed {
                owner: evidence.owner.clone(),
                file,
                after_ms: after.as_millis() as u64,
            };
        }
        if std::time::Instant::now() >= deadline {
            return Observation::NotFollowed {
                owner: evidence.owner.clone(),
                waited_ms: wait.as_millis() as u64,
            };
        }
        std::thread::sleep(POLL);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dms(files: Vec<PathBuf>) -> Evidence {
        Evidence {
            owner: "DankMaterialShell".into(),
            through: "DankMaterialShell".into(),
            files,
        }
    }

    #[test]
    fn another_setter_is_a_bypass_known_without_waiting() {
        let evidence = dms(vec![]);
        assert_eq!(
            bypassed(&evidence, "swww"),
            Some(Observation::Bypassed {
                owner: "DankMaterialShell".into(),
                setter: "swww".into(),
                through: "DankMaterialShell".into(),
            })
        );
        assert_eq!(bypassed(&evidence, "DankMaterialShell"), None);
    }

    #[test]
    fn only_a_change_after_the_wallpaper_counts() {
        let since = SystemTime::UNIX_EPOCH + Duration::from_secs(1000);
        let evidence = dms(vec!["/old".into(), "/new".into()]);
        let modified = |file: &Path| match file.to_str() {
            Some("/old") => Some(since - Duration::from_secs(5)),
            Some("/new") => Some(since + Duration::from_secs(3)),
            _ => None,
        };
        assert_eq!(
            changed(&evidence, since, &modified),
            Some(("/new".into(), Duration::from_secs(3)))
        );
        assert_eq!(changed(&dms(vec!["/old".into()]), since, &modified), None);
    }

    #[test]
    fn watching_sees_a_file_rewritten_meanwhile() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("dms-colors.json");
        std::fs::write(&file, "{}").unwrap();
        let since = SystemTime::now();
        let writer = {
            let file = file.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(300));
                std::fs::write(&file, "{\"new\":1}").unwrap();
            })
        };
        let seen = watch(
            &dms(vec![file.clone()]),
            "DankMaterialShell",
            since,
            Duration::from_secs(3),
        );
        writer.join().unwrap();
        assert!(matches!(seen, Observation::Followed { file: seen, .. } if seen == file));
    }

    #[test]
    fn watching_gives_up_after_the_wait() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("dms-colors.json");
        std::fs::write(&file, "{}").unwrap();
        // Written before the wallpaper: it does not count.
        std::thread::sleep(Duration::from_millis(20));
        let since = SystemTime::now();
        let seen = watch(
            &dms(vec![file]),
            "DankMaterialShell",
            since,
            Duration::from_millis(300),
        );
        assert_eq!(
            seen,
            Observation::NotFollowed {
                owner: "DankMaterialShell".into(),
                waited_ms: 300
            }
        );
    }

    #[test]
    fn the_wire_shape_the_interface_validates() {
        let followed = Observation::Followed {
            owner: "DMS".into(),
            file: "/c.json".into(),
            after_ms: 3000,
        };
        assert_eq!(
            serde_json::to_value(followed).unwrap(),
            serde_json::json!({ "state": "followed", "owner": "DMS", "file": "/c.json", "afterMs": 3000 })
        );
        let bypassed = Observation::Bypassed {
            owner: "DMS".into(),
            setter: "swww".into(),
            through: "DMS".into(),
        };
        assert_eq!(serde_json::to_value(bypassed).unwrap()["state"], "bypassed");
    }
}
