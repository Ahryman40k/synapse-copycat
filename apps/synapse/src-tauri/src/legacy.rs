//! What the application saved when it was still called Synapse.
//!
//! Renaming it moved every place it reads from. Without this, the first launch
//! under the new name would look like a first launch ever: no groups, no
//! slideshow, no preferences.
//!
//! Copied, never moved: the old files stay as they were, so a copy that goes
//! wrong costs nothing. The thumbnail cache is not carried — it rebuilds.

use std::io;
use std::path::{Path, PathBuf};

/// Copies the old settings to where they are read now, where nothing is there
/// yet. Must run before the state is built and before the webview opens.
pub fn carry_over() {
    if let Some(base) = base("XDG_CONFIG_HOME", ".config") {
        report(adopt(&base.join("synapse"), &base.join("moodlight")));
    }
    // The interface's own preferences. WebKit files them under the
    // application's identifier, which changed with the name.
    if let Some(base) = base("XDG_DATA_HOME", ".local/share") {
        report(adopt(
            &base.join("dev.ahryman.synapse/localstorage"),
            &base.join("dev.ahryman.moodlight/localstorage"),
        ));
    }
}

fn base(variable: &str, under_home: &str) -> Option<PathBuf> {
    std::env::var_os(variable)
        .map(PathBuf::from)
        .filter(|path| path.is_absolute())
        .or_else(|| std::env::var_os("HOME").map(|home| PathBuf::from(home).join(under_home)))
}

/// Never fatal: starting without the old settings beats not starting.
fn report(outcome: io::Result<bool>) {
    if let Err(error) = outcome {
        eprintln!("warn: settings saved under the former name were not copied: {error}");
    }
}

/// `Ok(true)` when something was copied. Whatever already sits at `new` wins.
///
/// Through a temporary directory then a rename, so an interrupted copy is not
/// mistaken for a finished one on the next launch.
fn adopt(old: &Path, new: &Path) -> io::Result<bool> {
    if new.exists() || !old.is_dir() {
        return Ok(false);
    }
    let partial = new.with_extension("partial");
    if partial.exists() {
        std::fs::remove_dir_all(&partial)?;
    }
    copy(old, &partial)?;
    std::fs::rename(&partial, new)?;
    Ok(true)
}

fn copy(from: &Path, to: &Path) -> io::Result<()> {
    std::fs::create_dir_all(to)?;
    for entry in std::fs::read_dir(from)? {
        let entry = entry?;
        let target = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy(&entry.path(), &target)?;
        } else {
            std::fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn old_settings(root: &Path) -> PathBuf {
        let old = root.join("synapse");
        std::fs::create_dir_all(old.join("nested")).unwrap();
        std::fs::write(old.join("groups.json"), "old").unwrap();
        std::fs::write(old.join("nested/deep"), "deep").unwrap();
        old
    }

    #[test]
    fn the_old_settings_are_copied_and_left_in_place() {
        let root = tempfile::tempdir().unwrap();
        let old = old_settings(root.path());
        // The parent may not exist either, as for the webview's storage.
        let new = root.path().join("app/moodlight");

        assert!(adopt(&old, &new).unwrap());

        assert_eq!(
            std::fs::read_to_string(new.join("groups.json")).unwrap(),
            "old"
        );
        assert_eq!(
            std::fs::read_to_string(new.join("nested/deep")).unwrap(),
            "deep"
        );
        assert!(old.join("groups.json").exists());
        assert!(!new.with_extension("partial").exists());
    }

    #[test]
    fn settings_under_the_new_name_are_never_overwritten() {
        let root = tempfile::tempdir().unwrap();
        let old = old_settings(root.path());
        let new = root.path().join("moodlight");
        std::fs::create_dir(&new).unwrap();
        std::fs::write(new.join("groups.json"), "new").unwrap();

        assert!(!adopt(&old, &new).unwrap());

        assert_eq!(
            std::fs::read_to_string(new.join("groups.json")).unwrap(),
            "new"
        );
    }

    #[test]
    fn an_interrupted_copy_starts_again() {
        let root = tempfile::tempdir().unwrap();
        let old = old_settings(root.path());
        let new = root.path().join("moodlight");
        std::fs::create_dir(new.with_extension("partial")).unwrap();
        std::fs::write(new.with_extension("partial").join("half"), "").unwrap();

        assert!(adopt(&old, &new).unwrap());

        assert!(new.join("groups.json").exists());
        assert!(!new.join("half").exists());
    }

    #[test]
    fn nothing_to_carry_creates_nothing() {
        let root = tempfile::tempdir().unwrap();
        let new = root.path().join("moodlight");

        assert!(!adopt(&root.path().join("synapse"), &new).unwrap());

        assert!(!new.exists());
    }
}
