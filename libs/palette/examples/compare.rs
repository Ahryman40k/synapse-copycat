//! Every palette style over the same pictures, on one page, to judge by eye.
//!
//! ```sh
//! cargo run -p palette --example compare -- ~/Pictures/Wallpapers > compare.html
//! ```
//!
//! Folders are read one level deep. The page links the pictures by path, so it
//! is meant to be opened on the machine that ran it.

use std::path::{Path, PathBuf};

use palette::{extract_with, Rgb, Style};

const COUNT: usize = 5;
const IMAGES: [&str; 6] = ["jpg", "jpeg", "png", "webp", "gif", "bmp"];

fn main() {
    let mut pictures: Vec<PathBuf> = std::env::args()
        .skip(1)
        .flat_map(|argument| pictures_in(Path::new(&argument)))
        .collect();
    pictures.sort();

    if pictures.is_empty() {
        eprintln!("usage: compare <image or folder>... > compare.html");
        std::process::exit(2);
    }

    println!("{}", HEAD);
    for picture in &pictures {
        println!(
            "<section><img src=\"file://{}\" alt=\"\"><div><h2>{}</h2>",
            escape(&picture.display().to_string()),
            escape(&picture.file_name().unwrap_or_default().to_string_lossy())
        );
        for style in Style::ALL {
            match extract_with(picture, COUNT, style) {
                Ok(colours) => println!("{}", row(style, &colours)),
                Err(error) => println!("<p>{}: {}</p>", style.name(), escape(&error.to_string())),
            }
        }
        println!("</div></section>");
    }
    println!("</body></html>");
}

fn pictures_in(path: &Path) -> Vec<PathBuf> {
    if path.is_dir() {
        std::fs::read_dir(path)
            .map(|entries| {
                entries
                    .filter_map(|entry| entry.ok().map(|entry| entry.path()))
                    .filter(|path| is_picture(path))
                    .collect()
            })
            .unwrap_or_default()
    } else if is_picture(path) {
        vec![path.to_path_buf()]
    } else {
        Vec::new()
    }
}

fn is_picture(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| IMAGES.contains(&extension.to_lowercase().as_str()))
}

fn row(style: Style, colours: &[Rgb]) -> String {
    let swatches: String = colours
        .iter()
        .map(|colour| {
            let hex = format!("#{:02x}{:02x}{:02x}", colour.r, colour.g, colour.b);
            format!("<span style=\"background:{hex}\" title=\"{hex}\">{hex}</span>")
        })
        .collect();
    let gradient: Vec<String> = colours
        .iter()
        .map(|colour| format!("#{:02x}{:02x}{:02x}", colour.r, colour.g, colour.b))
        .collect();
    format!(
        "<div class=\"row\"><b>{}</b><p class=\"swatches\">{swatches}</p><i style=\"background:linear-gradient(90deg,{})\"></i></div>",
        style.name(),
        gradient.join(",")
    )
}

fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('"', "&quot;")
}

const HEAD: &str = r#"<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<title>Palette styles compared</title>
<style>
  body { font: 14px system-ui, sans-serif; background: #16181c; color: #e8e8ea; margin: 2rem; }
  section { display: grid; grid-template-columns: 22rem 1fr; gap: 1.5rem; margin-bottom: 2.5rem; }
  section > img { width: 100%; border-radius: 0.5rem; }
  h2 { font-size: 0.95rem; font-weight: 500; margin: 0 0 0.75rem; color: #a8acb4; }
  .row { display: grid; grid-template-columns: 6rem 1fr 10rem; align-items: center; gap: 0.75rem; margin-bottom: 0.5rem; }
  .swatches { display: flex; margin: 0; }
  .swatches span { flex: 1; height: 2.5rem; display: flex; align-items: end; justify-content: center;
    font: 11px ui-monospace, monospace; color: #0008; padding-bottom: 0.2rem; }
  .row i { height: 2.5rem; border-radius: 0.4rem; }
</style></head><body>
<h1>Palette styles compared</h1>
<p>Each picture, three ways: <b>faithful</b> (each cluster by its mean), <b>chromatic</b> (greys left out, each cluster by its colourful end), <b>vivid</b> (chromatic, pushed to the edge of sRGB for lights). The bar on the right is the palette as a strip would blend it.</p>"#;
