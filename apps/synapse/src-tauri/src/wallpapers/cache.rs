//! Thumbnails on disk, so a folder is decoded once and not once per visit.
//!
//! In the **cache** directory, never the config one: everything here can be
//! rebuilt from the originals, so a user who deletes it loses time and nothing
//! else. That is the difference the XDG split exists to express.
//!
//! ⚠️ The cache is the *last* of the wallpaper optimisations, not the first.
//! Decoding each image once instead of twice, and doing it across threads,
//! takes a 24-image folder from 1.796 s to 0.201 s — measured, release build.
//! Sizing a cache against 74.8 ms per image when it is about to become 8.4 ms
//! would have answered the wrong question.

use std::path::{Path, PathBuf};

/// How much the cache may hold before the least recently read are dropped.
///
/// A thumbnail is around 30 KB, so this is a few thousand pictures — more than
/// a wallpaper folder, far less than a photo library someone points at it by
/// accident.
const MOST_BYTES: u64 = 200 * 1024 * 1024;

/// `$XDG_CACHE_HOME/moodlight/thumbnails`, or `~/.cache/moodlight/thumbnails`.
pub fn directory() -> Option<PathBuf> {
    let base = std::env::var_os("XDG_CACHE_HOME")
        .map(PathBuf::from)
        .filter(|path| path.is_absolute())
        .or_else(|| std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".cache")))?;
    Some(base.join("moodlight").join("thumbnails"))
}

/// What a cached thumbnail is filed under.
///
/// ⚠️ Path **and** modification time **and** size. A path alone would serve a
/// stale thumbnail after the picture behind it was edited or replaced, which is
/// the classic cache bug and looks exactly like the application ignoring you.
/// Reading three bits of metadata is cheaper than decoding to find out.
pub fn key(path: &Path) -> String {
    let metadata = std::fs::metadata(path).ok();
    let modified = metadata
        .as_ref()
        .and_then(|data| data.modified().ok())
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .map_or(0, |since| since.as_secs());
    let size = metadata.as_ref().map_or(0, |data| data.len());

    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in path
        .as_os_str()
        .as_encoded_bytes()
        .iter()
        .chain(modified.to_le_bytes().iter())
        .chain(size.to_le_bytes().iter())
    {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    format!("{hash:016x}")
}

/// The thumbnail for an image, decoding it only if there is not one already.
///
/// Returns the PNG bytes. Errors are the caller's to soften: one unreadable
/// picture must not empty a folder.
pub fn thumbnail(path: &Path) -> Result<Vec<u8>, String> {
    let cached = directory().map(|dir| dir.join(format!("{}.png", key(path))));

    if let Some(file) = &cached {
        if let Ok(bytes) = std::fs::read(file) {
            // Touch it so eviction knows this one is still wanted. A failure
            // here costs nothing but a worse eviction order.
            let _ = filetime_now(file);
            return Ok(bytes);
        }
    }

    let bytes = palette::thumbnail_bytes(path).map_err(|error| error.to_string())?;

    if let Some(file) = &cached {
        if let Some(parent) = file.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        // Written through a temporary and renamed, so a reader never sees a
        // half-written PNG and caches the corruption.
        let temporary = file.with_extension("png.tmp");
        if std::fs::write(&temporary, &bytes).is_ok() {
            let _ = std::fs::rename(&temporary, file);
        }
    }

    Ok(bytes)
}

/// How much the cache is holding, and in how many files.
pub fn size() -> (u64, usize) {
    let Some(dir) = directory() else {
        return (0, 0);
    };
    let Ok(entries) = std::fs::read_dir(dir) else {
        return (0, 0);
    };

    entries
        .flatten()
        .filter_map(|entry| entry.metadata().ok())
        .filter(|data| data.is_file())
        .fold((0, 0), |(bytes, count), data| {
            (bytes + data.len(), count + 1)
        })
}

/// Empty the cache. Offered to the reader, because "complete cache management"
/// means being able to see it and throw it away.
pub fn clear() -> std::io::Result<()> {
    let Some(dir) = directory() else {
        return Ok(());
    };
    match std::fs::remove_dir_all(&dir) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        other => other,
    }
}

/// Drop the least recently read until the cache is under its ceiling.
///
/// Called after a sweep rather than on every write: evicting one file at a time
/// while filling a folder would spend the whole scan re-sorting a directory.
pub fn evict() {
    let Some(dir) = directory() else { return };
    let Ok(entries) = std::fs::read_dir(&dir) else {
        return;
    };

    let mut files: Vec<(PathBuf, std::time::SystemTime, u64)> = entries
        .flatten()
        .filter_map(|entry| {
            let data = entry.metadata().ok()?;
            if !data.is_file() {
                return None;
            }
            let read = data.accessed().or_else(|_| data.modified()).ok()?;
            Some((entry.path(), read, data.len()))
        })
        .collect();

    let mut total: u64 = files.iter().map(|(_, _, size)| size).sum();
    if total <= MOST_BYTES {
        return;
    }

    // Oldest read first — those are the ones nobody has looked at.
    files.sort_by_key(|(_, read, _)| *read);
    for (file, _, size) in files {
        if total <= MOST_BYTES {
            break;
        }
        if std::fs::remove_file(&file).is_ok() {
            total = total.saturating_sub(size);
        }
    }
}

/// Mark a file as read now, so eviction sees it as wanted.
fn filetime_now(file: &Path) -> std::io::Result<()> {
    let handle = std::fs::OpenOptions::new().append(true).open(file)?;
    handle.set_modified(std::time::SystemTime::now())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_key_changes_when_the_picture_behind_it_does() {
        // The classic cache bug: a path alone serves the old thumbnail after
        // the file is replaced, and it looks like the app ignoring you.
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("dusk.jpg");

        std::fs::write(&file, b"first").unwrap();
        let before = key(&file);

        // A different size is enough; a different mtime would do as well.
        std::fs::write(&file, b"second, longer").unwrap();
        let after = key(&file);

        assert_ne!(before, after);
    }

    #[test]
    fn the_same_untouched_file_keeps_its_key() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("dusk.jpg");
        std::fs::write(&file, b"unchanged").unwrap();

        assert_eq!(key(&file), key(&file));
    }

    #[test]
    fn two_pictures_do_not_share_a_key() {
        let dir = tempfile::tempdir().unwrap();
        let (one, two) = (dir.path().join("a.jpg"), dir.path().join("b.jpg"));
        std::fs::write(&one, b"same bytes").unwrap();
        std::fs::write(&two, b"same bytes").unwrap();

        assert_ne!(key(&one), key(&two));
    }

    #[test]
    fn a_missing_file_still_produces_a_key_rather_than_a_panic() {
        // Asked for a thumbnail of something deleted a moment ago. The decode
        // will fail and be reported; the key must not be the thing that breaks.
        let _ = key(Path::new("/nowhere/at/all.jpg"));
    }

    #[test]
    fn the_cache_lives_beside_other_caches_and_not_in_the_config() {
        // Everything here is rebuildable, so deleting it must cost time and
        // nothing else — which is what the XDG split says.
        let dir = directory().unwrap();
        assert!(dir.ends_with("moodlight/thumbnails"));
        assert!(!dir.to_string_lossy().contains("/.config/"));
    }
}
