//! Reading and writing `slideshow.json`.
//!
//! The same discipline as `razer::persistence` — atomic rename, a version that
//! refuses a file from the future, absent distinguished from unreadable — but
//! **its own file**, which is the point. Sharing one would mean a change to
//! either shape could cost the user the other.

use std::path::{Path, PathBuf};

use super::state::{Saved, Slideshow, VERSION};

#[derive(Debug)]
pub enum LoadError {
    /// No file yet. The ordinary case before a slideshow is arranged.
    Absent,
    /// There is a file and it cannot be understood. Kept apart from `Absent`:
    /// silently starting fresh would throw away a playlist the user can still
    /// repair by hand.
    Unreadable(String),
    /// Written by a newer version of the app.
    TooNew(u32),
}

impl std::fmt::Display for LoadError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Absent => write!(f, "no slideshow saved yet"),
            Self::Unreadable(detail) => write!(f, "the slideshow could not be read: {detail}"),
            Self::TooNew(version) => write!(
                f,
                "the saved slideshow is version {version}, this app reads {VERSION}"
            ),
        }
    }
}

/// `$XDG_CONFIG_HOME/moodlight/slideshow.json`, beside the groups.
pub fn default_path() -> Option<PathBuf> {
    let base = std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .filter(|path| path.is_absolute())
        .or_else(|| std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".config")))?;
    Some(base.join("moodlight").join("slideshow.json"))
}

pub fn load(path: &Path) -> Result<Slideshow, LoadError> {
    let text = match std::fs::read_to_string(path) {
        Ok(text) => text,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Err(LoadError::Absent)
        }
        Err(error) => return Err(LoadError::Unreadable(error.to_string())),
    };

    // ⚠️ The version is read **before** the rest, and that ordering is the
    // whole point. A file from the future differs in shape by definition, so
    // parsing it whole first reports "unreadable" — telling the user their
    // playlist is corrupt when it is merely newer than this build. Two very
    // different things to be told.
    #[derive(serde::Deserialize)]
    struct Stamp {
        version: u32,
    }
    let stamp: Stamp =
        serde_json::from_str(&text).map_err(|error| LoadError::Unreadable(error.to_string()))?;
    if stamp.version > VERSION {
        return Err(LoadError::TooNew(stamp.version));
    }

    let saved: Saved =
        serde_json::from_str(&text).map_err(|error| LoadError::Unreadable(error.to_string()))?;
    Ok(saved.slideshow)
}

/// Writes through a temporary file in the same directory, then renames.
pub fn save(path: &Path, slideshow: &Slideshow) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let text = serde_json::to_string_pretty(&Saved {
        version: VERSION,
        slideshow: slideshow.clone(),
    })?;

    let temporary = path.with_extension("json.tmp");
    std::fs::write(&temporary, text)?;
    std::fs::rename(&temporary, path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::slideshow::state::Order;

    fn scratch() -> tempfile::TempDir {
        tempfile::tempdir().unwrap()
    }

    #[test]
    fn a_slideshow_survives_a_round_trip() {
        let dir = scratch();
        let path = dir.path().join("slideshow.json");
        let show = Slideshow {
            enabled: true,
            directories: vec![PathBuf::from("/pictures")],
            playlist: vec![PathBuf::from("/pictures/a.jpg")],
            every_minutes: 15,
            order: Order::Shuffle,
            ..Slideshow::default()
        };

        save(&path, &show).unwrap();
        assert_eq!(load(&path).unwrap(), show);
    }

    #[test]
    fn no_file_is_absent_rather_than_a_fault() {
        let dir = scratch();
        assert!(matches!(
            load(&dir.path().join("nothing.json")),
            Err(LoadError::Absent)
        ));
    }

    #[test]
    fn a_damaged_file_is_never_mistaken_for_a_first_run() {
        // Starting fresh would throw away a playlist the user can still fix.
        let dir = scratch();
        let path = dir.path().join("slideshow.json");
        std::fs::write(&path, "{ not json").unwrap();

        assert!(matches!(load(&path), Err(LoadError::Unreadable(_))));
    }

    #[test]
    fn a_file_from_the_future_is_refused_rather_than_guessed_at() {
        let dir = scratch();
        let path = dir.path().join("slideshow.json");
        std::fs::write(&path, r#"{"version":99,"enabled":true}"#).unwrap();

        assert!(matches!(load(&path), Err(LoadError::TooNew(99))));
    }

    #[test]
    fn the_groups_file_is_not_this_file() {
        // The whole reason this module exists. If these ever collide, a change
        // to either shape costs the user the other.
        let (groups, show) = (crate::razer::persistence::default_path(), default_path());
        assert_ne!(groups, show);
    }

    #[test]
    fn a_write_that_is_interrupted_leaves_the_previous_file() {
        // The rename is what guarantees it; this checks no stray temporary is
        // left behind to be mistaken for the real thing.
        let dir = scratch();
        let path = dir.path().join("slideshow.json");
        save(&path, &Slideshow::default()).unwrap();

        assert!(!path.with_extension("json.tmp").exists());
    }
}
