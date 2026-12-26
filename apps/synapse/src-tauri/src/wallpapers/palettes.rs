//! The show's palettes, on disk, so a picture is decoded for its colours once
//! and not at every launch.
//!
//! **Only the show's pictures.** The bank can be a whole photo folder; the
//! show is the handful that plays, and the only pictures whose colours are
//! asked for over and over — by every card, and by every rotation. So the
//! file holds the playlist's pictures and nothing else: each time the
//! arrangement is saved, what left it is dropped.
//!
//! **Every style, side by side.** A picture's entry carries one palette per
//! generator and size (`vivid/5`, `faithful/5`…), so offering a choice of
//! style later never costs a second decode of what was already worked out —
//! and a generator retuned (`palette::VERSION`) is recognised as stale rather
//! than served.
//!
//! ⚠️ **A palette can be computed before its picture is in the show.** The
//! window asks for the colours of what it is adding, and the arrangement that
//! adds it may arrive after — two IPC calls, no order between them. So every
//! palette worked out this session is kept in memory, and the moment its
//! picture joins the show it is written down too.
//!
//! Beside the thumbnails, in the cache directory: everything here can be
//! rebuilt from the originals.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use serde::{Deserialize, Serialize};

/// One picture: what it was when its colours were taken, and its colours.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
struct Entry {
    /// `cache::key` — path, modification time, size. A picture edited since
    /// gets a different key, and its palettes are made again.
    key: String,
    /// `<style>/<size>` → colours.
    palettes: HashMap<String, Vec<String>>,
}

/// The file. The version is the generator's, so a retuned one empties it.
#[derive(Debug, Default, Serialize, Deserialize)]
struct File {
    version: u32,
    pictures: HashMap<PathBuf, Entry>,
}

/// What is known, and which pictures are worth keeping on disk.
#[derive(Debug, Default)]
pub struct Palettes {
    known: HashMap<PathBuf, Entry>,
    wanted: HashSet<PathBuf>,
}

fn slot(style: palette::Style, size: usize) -> String {
    format!("{}/{size}", style.name())
}

impl Palettes {
    /// From what a file held — or nothing, if it was made by another
    /// generator version.
    fn from_file(file: File) -> Self {
        if file.version != palette::VERSION {
            return Self::default();
        }
        Self {
            wanted: file.pictures.keys().cloned().collect(),
            known: file.pictures,
        }
    }

    fn to_file(&self) -> File {
        File {
            version: palette::VERSION,
            pictures: self
                .known
                .iter()
                .filter(|(path, _)| self.wanted.contains(*path))
                .map(|(path, entry)| (path.clone(), entry.clone()))
                .collect(),
        }
    }

    /// The colours, if they were worked out for this picture as it is now.
    pub fn get(
        &self,
        path: &Path,
        key: &str,
        style: palette::Style,
        size: usize,
    ) -> Option<Vec<String>> {
        self.known
            .get(path)
            .filter(|entry| entry.key == key)?
            .palettes
            .get(&slot(style, size))
            .cloned()
    }

    /// Record a palette. Says whether the file should be written: only when
    /// the picture is one of the show's.
    pub fn put(
        &mut self,
        path: &Path,
        key: &str,
        style: palette::Style,
        size: usize,
        colours: Vec<String>,
    ) -> bool {
        let entry = self
            .known
            .entry(path.to_path_buf())
            .or_insert_with(|| Entry {
                key: key.to_owned(),
                palettes: HashMap::new(),
            });
        if entry.key != key {
            // Edited since: what was stored describes another picture.
            entry.key = key.to_owned();
            entry.palettes.clear();
        }
        entry.palettes.insert(slot(style, size), colours);
        self.wanted.contains(path)
    }

    /// The show is now these pictures. Says whether the file should change.
    pub fn keep_only<'a>(&mut self, playlist: impl IntoIterator<Item = &'a PathBuf>) -> bool {
        let wanted: HashSet<PathBuf> = playlist.into_iter().cloned().collect();
        let changed = wanted != self.wanted;
        self.wanted = wanted;
        changed
    }
}

/// `…/moodlight/palettes.json`, beside the thumbnails directory.
fn file_path() -> Option<PathBuf> {
    Some(super::cache::directory()?.parent()?.join("palettes.json"))
}

fn shared() -> &'static Mutex<Palettes> {
    static SHARED: OnceLock<Mutex<Palettes>> = OnceLock::new();
    SHARED.get_or_init(|| {
        let loaded = file_path()
            .and_then(|path| std::fs::read(path).ok())
            .and_then(|bytes| serde_json::from_slice::<File>(&bytes).ok())
            .map(Palettes::from_file)
            .unwrap_or_default();
        Mutex::new(loaded)
    })
}

fn write(palettes: &Palettes) {
    let Some(path) = file_path() else { return };
    let Ok(bytes) = serde_json::to_vec(&palettes.to_file()) else {
        return;
    };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    // Through a temporary and a rename, like the thumbnails: a reader never
    // sees half a file.
    let temporary = path.with_extension("json.tmp");
    if std::fs::write(&temporary, bytes).is_ok() {
        let _ = std::fs::rename(&temporary, &path);
    }
}

/// A picture's palette, from the cache or worked out and kept.
pub fn palette(
    path: &Path,
    style: palette::Style,
    size: usize,
    make: impl FnOnce() -> Result<Vec<String>, String>,
) -> Result<Vec<String>, String> {
    let key = super::cache::key(path);
    if let Some(colours) = shared()
        .lock()
        .ok()
        .and_then(|held| held.get(path, &key, style, size))
    {
        return Ok(colours);
    }

    // Decoded outside the lock: one slow picture must not hold up the others.
    let colours = make()?;

    if let Ok(mut held) = shared().lock() {
        if held.put(path, &key, style, size, colours.clone()) {
            write(&held);
        }
    }
    Ok(colours)
}

/// The show changed: keep its pictures on disk, and only those.
pub fn keep_only<'a>(playlist: impl IntoIterator<Item = &'a PathBuf>) {
    if let Ok(mut held) = shared().lock() {
        if held.keep_only(playlist) {
            write(&held);
        }
    }
}

/// Forget everything — with the thumbnails, when the reader empties the cache.
pub fn clear() -> std::io::Result<()> {
    if let Ok(mut held) = shared().lock() {
        held.known.clear();
    }
    let Some(path) = file_path() else {
        return Ok(());
    };
    match std::fs::remove_file(path) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        other => other,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use palette::Style;

    fn colours(hex: &str) -> Vec<String> {
        vec![hex.to_owned()]
    }

    fn harbour() -> PathBuf {
        PathBuf::from("/pictures/harbour.jpg")
    }

    #[test]
    fn serves_what_it_worked_out() {
        let mut palettes = Palettes::default();
        palettes.put(&harbour(), "k1", Style::Vivid, 5, colours("#ff0000"));
        assert_eq!(
            palettes.get(&harbour(), "k1", Style::Vivid, 5),
            Some(colours("#ff0000"))
        );
    }

    #[test]
    fn keeps_each_style_apart() {
        let mut palettes = Palettes::default();
        palettes.put(&harbour(), "k1", Style::Vivid, 5, colours("#ff0000"));
        palettes.put(&harbour(), "k1", Style::Faithful, 5, colours("#808080"));

        assert_eq!(
            palettes.get(&harbour(), "k1", Style::Vivid, 5),
            Some(colours("#ff0000"))
        );
        assert_eq!(
            palettes.get(&harbour(), "k1", Style::Faithful, 5),
            Some(colours("#808080"))
        );
        assert_eq!(palettes.get(&harbour(), "k1", Style::Chromatic, 5), None);
        assert_eq!(
            palettes.get(&harbour(), "k1", Style::Vivid, 3),
            None,
            "another size"
        );
    }

    #[test]
    fn a_picture_edited_since_is_worked_out_again() {
        let mut palettes = Palettes::default();
        palettes.put(&harbour(), "before", Style::Vivid, 5, colours("#ff0000"));
        palettes.put(&harbour(), "before", Style::Faithful, 5, colours("#808080"));
        assert_eq!(palettes.get(&harbour(), "after", Style::Vivid, 5), None);

        // Storing the new picture's palette drops the old picture's others.
        palettes.put(&harbour(), "after", Style::Vivid, 5, colours("#00ff00"));
        assert_eq!(palettes.get(&harbour(), "after", Style::Faithful, 5), None);
    }

    #[test]
    fn only_the_show_s_pictures_are_written_down() {
        let mut palettes = Palettes::default();
        let pine = PathBuf::from("/pictures/pine.jpg");
        palettes.keep_only([&harbour()]);

        assert!(palettes.put(&harbour(), "k", Style::Vivid, 5, colours("#ff0000")));
        assert!(!palettes.put(&pine, "k", Style::Vivid, 5, colours("#00ff00")));
        let file = palettes.to_file();
        assert_eq!(file.pictures.keys().collect::<Vec<_>>(), vec![&harbour()]);
    }

    #[test]
    fn a_palette_worked_out_before_its_picture_joined_is_kept_when_it_does() {
        // The window asked for the colours, then saved the arrangement.
        let mut palettes = Palettes::default();
        palettes.put(&harbour(), "k", Style::Vivid, 5, colours("#ff0000"));
        assert!(palettes.to_file().pictures.is_empty());

        assert!(palettes.keep_only([&harbour()]), "the file must be written");
        assert_eq!(palettes.to_file().pictures.len(), 1);
    }

    #[test]
    fn a_picture_taken_out_of_the_show_leaves_the_file() {
        let mut palettes = Palettes::default();
        palettes.keep_only([&harbour()]);
        palettes.put(&harbour(), "k", Style::Vivid, 5, colours("#ff0000"));

        assert!(palettes.keep_only([]));
        assert!(palettes.to_file().pictures.is_empty());
        assert!(!palettes.keep_only([]), "nothing changed, nothing to write");
    }

    #[test]
    fn another_generator_version_starts_from_nothing() {
        let mut stale = Palettes::default();
        stale.keep_only([&harbour()]);
        stale.put(&harbour(), "k", Style::Vivid, 5, colours("#ff0000"));
        let mut file = stale.to_file();

        let reread = Palettes::from_file(
            serde_json::from_slice(&serde_json::to_vec(&file).unwrap()).unwrap(),
        );
        assert_eq!(
            reread.get(&harbour(), "k", Style::Vivid, 5),
            Some(colours("#ff0000"))
        );

        file.version = palette::VERSION + 1;
        assert_eq!(
            Palettes::from_file(file).get(&harbour(), "k", Style::Vivid, 5),
            None
        );
    }
}
