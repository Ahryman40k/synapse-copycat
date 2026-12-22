//! A folder of images, and the colours in them.
//!
//! The interface asks for a folder once; everything after that is derived. What
//! crosses the IPC is a thumbnail and a palette — never a path the webview
//! would have to load, because reading an arbitrary path from there means
//! opening the asset protocol to the whole filesystem, and the browser path has
//! no filesystem at all. One shape works in both.

pub mod cache;
pub mod palettes;

use std::path::Path;

use serde::Serialize;
use tauri_plugin_dialog::DialogExt;

/// How many colours are pulled from each image.
///
/// Five is what a picture usually has to say. Fewer loses the accent that makes
/// it recognisable; more starts returning two shades of the same sky.
const PALETTE_SIZE: usize = 5;

/// How a picture's colours are picked. Vivid, because these palettes are
/// played on lights: the faithful mean of a soft picture is five greys, which
/// an LED shows as a dim white. `palette`'s `compare` example shows every
/// style over a folder, to change this by eye rather than by guess.
const PALETTE_STYLE: palette::Style = palette::Style::Vivid;

/// What the thumbnail cache is holding.
#[derive(Debug, Clone, Serialize)]
pub struct CacheSize {
    pub bytes: u64,
    pub files: usize,
}

/// A wallpaper setter this application knows, and whether it is usable here.
#[derive(Debug, Clone, Serialize)]
pub struct WallpaperSetter {
    /// `GNOME`, `swww`… shown to the reader.
    pub name: String,
    /// The program it drives, so a reader can tell why it is or is not there.
    pub program: String,
    /// Whether it was found here — its desktop, shell or daemon running and
    /// its program installed. The others are listed so the reader can name
    /// one anyway when the guess is wrong.
    pub found: bool,
}

/// Which setters were found here, most appropriate first.
///
/// ⚠️ Reported rather than assumed. A control that silently does nothing on
/// three desktops out of four is worse than one that says what it found — and
/// "nothing found" is a real answer this application has to be able to give.
pub fn setters() -> Vec<WallpaperSetter> {
    let found = wallpaper::available();
    // Found ones first, in the order they would be used; then the rest.
    found
        .iter()
        .chain(
            wallpaper::Setter::all()
                .iter()
                .filter(|setter| !found.contains(setter)),
        )
        .map(|setter| WallpaperSetter {
            name: setter.name().to_owned(),
            program: setter.program().to_owned(),
            found: found.contains(setter),
        })
        .collect()
}

/// Extensions worth trying. Anything else in the folder is somebody's notes.
const IMAGES: &[&str] = &["jpg", "jpeg", "png", "webp", "gif", "bmp"];

/// Ask for a folder. `None` when the dialog was dismissed, which is not an
/// error and must not be reported as one.
pub fn choose_folder(app: &tauri::AppHandle) -> Option<String> {
    app.dialog()
        .file()
        .blocking_pick_folder()
        .and_then(|folder| folder.into_path().ok())
        .map(|path| path.display().to_string())
}

/// What an image in the bank looks like before anything is decoded.
///
/// ⚠️ **No thumbnail and no palette.** Listing a folder used to decode every
/// picture twice and return ~36 KB of base64 apiece — a 200-image folder was
/// 15 seconds and 7 MB of JSON in one reply. Neither a cache nor more threads
/// fixes the size of that payload; fetching per tile does. The grid asks for
/// what it is about to show.
#[derive(Debug, Clone, Serialize)]
pub struct Listed {
    pub path: String,
    pub name: String,
}

/// Every image in the folders given, by name, without opening any of them.
///
/// ⚠️ Not recursive. A wallpaper folder is a wallpaper folder; walking into
/// whatever else is under it turns "choose a folder" into "scan my home
/// directory", which is a different thing to consent to.
pub fn bank(folders: &[String]) -> Vec<Listed> {
    let mut found: Vec<Listed> = folders
        .iter()
        .flat_map(|folder| match std::fs::read_dir(Path::new(folder)) {
            Ok(entries) => entries
                .filter_map(|entry| entry.ok())
                .map(|entry| entry.path())
                .filter(|path| path.is_file() && looks_like_an_image(path))
                .collect::<Vec<_>>(),
            Err(_) => {
                eprintln!("warn: {folder} could not be read");
                Vec::new()
            }
        })
        .map(|path| Listed {
            name: path
                .file_stem()
                .and_then(|stem| stem.to_str())
                .unwrap_or("untitled")
                .to_owned(),
            path: path.display().to_string(),
        })
        .collect();

    // Two folders can hold the same picture; showing it twice would let it be
    // added to a playlist twice and played twice in a row.
    found.sort_by(|a, b| a.path.cmp(&b.path));
    found.dedup_by(|a, b| a.path == b.path);

    // By name, so the grid does not reshuffle itself between visits — the order
    // a directory hands back is the filesystem's business, not an order.
    found.sort_by_key(|listed| listed.name.to_lowercase());
    found
}

/// One image's thumbnail, from the cache when it is there.
pub fn thumbnail(path: &str) -> Result<String, String> {
    let bytes = cache::thumbnail(Path::new(path))?;
    Ok(format!("data:image/png;base64,{}", palette_base64(&bytes)))
}

/// One image's palette. Decoded on demand, which is once per picture chosen
/// rather than once per picture in the folder — and, for the show's
/// pictures, once at all: `palettes` keeps them on disk.
pub fn palette_of(path: &str) -> Result<Vec<String>, String> {
    let path = Path::new(path);
    palettes::palette(path, PALETTE_STYLE, PALETTE_SIZE, || {
        Ok(palette::extract_with(path, PALETTE_SIZE, PALETTE_STYLE)
            .map_err(|error| error.to_string())?
            .into_iter()
            .map(|colour| format!("#{:02x}{:02x}{:02x}", colour.r, colour.g, colour.b))
            .collect())
    })
}

/// Base64, the same alphabet `palette` writes.
fn palette_base64(bytes: &[u8]) -> String {
    const ALPHABET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let triple = chunk.iter().enumerate().fold(0u32, |value, (index, byte)| {
            value | (u32::from(*byte) << (16 - 8 * index))
        });
        for index in 0..4 {
            if index <= chunk.len() {
                out.push(ALPHABET[((triple >> (18 - 6 * index)) & 0x3f) as usize] as char);
            } else {
                out.push('=');
            }
        }
    }
    out
}

fn looks_like_an_image(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .map(|extension| IMAGES.contains(&extension.to_lowercase().as_str()))
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn takes_only_things_that_could_be_images() {
        assert!(looks_like_an_image(Path::new("/a/b.JPG")));
        assert!(looks_like_an_image(Path::new("/a/b.png")));
        // Somebody's notes, and a folder named like one.
        assert!(!looks_like_an_image(Path::new("/a/notes.txt")));
        assert!(!looks_like_an_image(Path::new("/a/b")));
    }

    #[test]
    fn a_folder_that_is_not_there_is_empty_rather_than_fatal() {
        assert!(bank(&["/definitely/not/here".into()]).is_empty());
    }

    #[test]
    fn the_bank_gathers_several_folders_and_sorts_by_name() {
        let root = tempfile::tempdir().unwrap();
        let (one, two) = (root.path().join("a"), root.path().join("b"));
        std::fs::create_dir_all(&one).unwrap();
        std::fs::create_dir_all(&two).unwrap();
        std::fs::write(one.join("zebra.jpg"), b"x").unwrap();
        std::fs::write(two.join("Antelope.png"), b"x").unwrap();
        std::fs::write(two.join("notes.txt"), b"x").unwrap();

        let found = bank(&[one.display().to_string(), two.display().to_string()]);

        let names: Vec<&str> = found.iter().map(|listed| listed.name.as_str()).collect();
        assert_eq!(names, vec!["Antelope", "zebra"], "sorted, and no notes");
    }

    #[test]
    fn one_picture_in_two_folders_appears_once() {
        // Otherwise it could be added to a playlist twice and played twice in
        // a row, which reads as the timer having stuck.
        let root = tempfile::tempdir().unwrap();
        let folder = root.path().join("pictures");
        std::fs::create_dir_all(&folder).unwrap();
        std::fs::write(folder.join("dusk.jpg"), b"x").unwrap();

        let listed = folder.display().to_string();
        assert_eq!(bank(&[listed.clone(), listed]).len(), 1);
    }

    #[test]
    fn one_unreadable_folder_does_not_empty_the_others() {
        let root = tempfile::tempdir().unwrap();
        std::fs::write(root.path().join("dusk.jpg"), b"x").unwrap();

        let found = bank(&[
            "/definitely/not/here".into(),
            root.path().display().to_string(),
        ]);
        assert_eq!(found.len(), 1);
    }
}
