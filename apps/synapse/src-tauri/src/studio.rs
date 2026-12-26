//! The studio's library: compositions kept by name, between two runs.
//!
//! `$XDG_CONFIG_HOME/moodlight/compositions.json`, beside the groups and the
//! slideshow and, like them, **its own file**: a change to one shape must not
//! cost the user another. The same discipline — atomic rename, a version that
//! refuses a file from the future, absent kept apart from unreadable.
//!
//! A composition is **given to a group as a copy** (`set_group_composition`):
//! nothing here is referenced by a group, so removing or editing one never
//! reaches a group that took it.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tokio::sync::Mutex;

use crate::razer::engine::composition::Composition;

pub const VERSION: u32 = 1;

#[derive(Debug, Serialize, Deserialize)]
struct Saved {
    version: u32,
    compositions: Vec<Composition>,
}

pub struct Library {
    path: Option<PathBuf>,
    compositions: Mutex<Vec<Composition>>,
}

impl Library {
    /// Reads the saved library. A file that cannot be read is said, not
    /// overwritten: it is left as it is until something is saved.
    pub fn load() -> Self {
        let path = default_path();
        let compositions = match path.as_deref().map(read) {
            Some(Ok(compositions)) => compositions,
            Some(Err(Some(why))) => {
                eprintln!("warn: {why}");
                Vec::new()
            }
            Some(Err(None)) | None => Vec::new(),
        };
        Self::with(path, compositions)
    }

    pub fn with(path: Option<PathBuf>, compositions: Vec<Composition>) -> Self {
        Self {
            path,
            compositions: Mutex::new(compositions),
        }
    }

    pub async fn list(&self) -> Vec<Composition> {
        self.compositions.lock().await.clone()
    }

    /// Saves under its name: a composition of the same name is replaced, in
    /// place; a new one goes at the end.
    pub async fn save(&self, composition: Composition) -> Result<(), String> {
        let name = composition.name.trim();
        if name.is_empty() {
            return Err("a composition needs a name to be saved".into());
        }
        let mut compositions = self.compositions.lock().await;
        match compositions
            .iter_mut()
            .find(|kept| kept.name == composition.name)
        {
            Some(kept) => *kept = composition,
            None => compositions.push(composition),
        }
        self.write(&compositions)
    }

    pub async fn remove(&self, name: &str) -> Result<(), String> {
        let mut compositions = self.compositions.lock().await;
        compositions.retain(|kept| kept.name != name);
        self.write(&compositions)
    }

    fn write(&self, compositions: &[Composition]) -> Result<(), String> {
        let Some(path) = &self.path else {
            return Ok(());
        };
        save(path, compositions)
            .map_err(|error| format!("could not save to {}: {error}", path.display()))
    }
}

/// `$XDG_CONFIG_HOME/moodlight/compositions.json`, beside the groups.
fn default_path() -> Option<PathBuf> {
    let base = std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .filter(|path| path.is_absolute())
        .or_else(|| std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".config")))?;
    Some(base.join("moodlight").join("compositions.json"))
}

/// `Err(None)` is no file yet — the ordinary case; `Err(Some(why))` is a file
/// that cannot be read.
fn read(path: &Path) -> Result<Vec<Composition>, Option<String>> {
    let text = match std::fs::read_to_string(path) {
        Ok(text) => text,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Err(None),
        Err(error) => return Err(Some(error.to_string())),
    };
    // The version first: a file from the future is newer, not corrupt.
    #[derive(Deserialize)]
    struct Stamp {
        version: u32,
    }
    let unreadable = |error: serde_json::Error| {
        Some(format!(
            "the compositions in {} could not be read: {error}",
            path.display()
        ))
    };
    let stamp: Stamp = serde_json::from_str(&text).map_err(unreadable)?;
    if stamp.version > VERSION {
        return Err(Some(format!(
            "the compositions are version {}, this app reads {VERSION}",
            stamp.version
        )));
    }
    let saved: Saved = serde_json::from_str(&text).map_err(unreadable)?;
    Ok(saved.compositions)
}

/// Through a temporary file, then a rename: a crash mid-write keeps the old.
fn save(path: &Path, compositions: &[Composition]) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let text = serde_json::to_string_pretty(&Saved {
        version: VERSION,
        compositions: compositions.to_vec(),
    })?;
    let temporary = path.with_extension("json.tmp");
    std::fs::write(&temporary, text)?;
    std::fs::rename(&temporary, path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::razer::engine::ambience::Ambience;
    use crate::razer::engine::frame::Rgb;

    fn named(name: &str, colour: Rgb) -> Composition {
        let mut composition = Composition::single(Ambience::still(colour));
        composition.name = name.into();
        composition
    }

    fn scratch(test: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("synapse-studio-{test}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir.join("compositions.json")
    }

    #[tokio::test]
    async fn saving_a_name_again_replaces_it_in_place() {
        let library = Library::with(None, Vec::new());
        library.save(named("A", Rgb::BLACK)).await.unwrap();
        library.save(named("B", Rgb::BLACK)).await.unwrap();
        library.save(named("A", Rgb::new(1, 2, 3))).await.unwrap();

        let list = library.list().await;
        assert_eq!(list.len(), 2);
        assert_eq!(list[0], named("A", Rgb::new(1, 2, 3)));
    }

    #[tokio::test]
    async fn a_nameless_composition_is_refused() {
        let library = Library::with(None, Vec::new());
        assert!(library.save(named("  ", Rgb::BLACK)).await.is_err());
        assert!(library.list().await.is_empty());
    }

    #[tokio::test]
    async fn the_library_survives_a_restart() {
        let path = scratch("restart");
        let library = Library::with(Some(path.clone()), Vec::new());
        library.save(named("Night desk", Rgb::BLACK)).await.unwrap();
        library.save(named("Gone", Rgb::BLACK)).await.unwrap();
        library.remove("Gone").await.unwrap();

        assert_eq!(read(&path).unwrap(), vec![named("Night desk", Rgb::BLACK)]);
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn a_file_from_the_future_is_newer_not_corrupt() {
        let path = scratch("future");
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, r#"{"version": 99, "whatever": true}"#).unwrap();
        let why = read(&path).unwrap_err().unwrap();
        assert!(why.contains("version 99"), "{why}");
        let _ = std::fs::remove_dir_all(path.parent().unwrap());
    }
}
