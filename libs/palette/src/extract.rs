use std::path::Path;

use image::imageops::FilterType;
use image::GenericImageView;

use crate::generator::{generator, Style};
use crate::oklab::{self, Oklab};
use crate::{Error, Result};

/// A colour, as everything outside this crate wants it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Rgb {
    pub r: u8,
    pub g: u8,
    pub b: u8,
}

/// How wide the image is scaled to before anything is counted.
///
/// A palette does not improve past this — the extra pixels are the same
/// colours again — and decoding a 4K wallpaper into ten thousand samples costs
/// nothing after it, while the cut over a million costs seconds.
const SAMPLE_WIDTH: u32 = 96;

/// How wide the thumbnail sent to the interface is.
const THUMB_WIDTH: u32 = 192;

/// Below this, a box holds one colour as far as an eye is concerned.
///
/// In OKLab, where 1.0 is the whole range of lightness — so this is well under
/// a step anyone could see, and comfortably above the noise a resize leaves.
const FLAT: f32 = 0.01;

/// The colours in an image, faithfully — see [`Style::Faithful`].
pub fn extract(path: &Path, count: usize) -> Result<Vec<Rgb>> {
    extract_with(path, count, Style::Faithful)
}

/// The colours in an image, as the given style picks them.
pub fn extract_with(path: &Path, count: usize, style: Style) -> Result<Vec<Rgb>> {
    let image = image::open(path).map_err(|error| Error::Unreadable {
        path: path.display().to_string(),
        detail: error.to_string(),
    })?;

    extract_from_with(&image, count, style)
}

/// The same, on an image already in hand. Exported so a test can build one
/// rather than carry a fixture file.
pub fn extract_from(image: &image::DynamicImage, count: usize) -> Result<Vec<Rgb>> {
    extract_from_with(image, count, Style::Faithful)
}

/// An image already in hand, in the given style.
pub fn extract_from_with(
    image: &image::DynamicImage,
    count: usize,
    style: Style,
) -> Result<Vec<Rgb>> {
    if count == 0 || count > 16 {
        return Err(Error::Count(count));
    }

    let small = image.resize(SAMPLE_WIDTH, SAMPLE_WIDTH, FilterType::Triangle);
    let samples: Vec<Oklab> = small
        .pixels()
        .map(|(_, _, pixel)| oklab::from_srgb(pixel.0[0], pixel.0[1], pixel.0[2]))
        .collect();

    if samples.is_empty() {
        return Ok(Vec::new());
    }

    let mut colours = generator(style).generate(&samples, count);

    // Ordered by hue, because these are laid *along* a device: adjacent entries
    // are adjacent on the strip, and sorting by how common they are would put
    // unrelated hues next to each other and blend through whatever lies
    // between. By population would be the faithful order for a swatch list;
    // this is not one.
    colours.sort_by(|a, b| {
        oklab::hue(*a)
            .partial_cmp(&oklab::hue(*b))
            .unwrap_or(std::cmp::Ordering::Equal)
    });

    Ok(colours
        .into_iter()
        .map(|colour| {
            let (r, g, b) = oklab::to_srgb(colour);
            Rgb { r, g, b }
        })
        .collect())
}

/// Which dimensions of OKLab a cut may split along.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Axes {
    /// Lightness and both opponent axes — two shades of one hue are two
    /// colours.
    All,
    /// The opponent axes only. For a style that sets lightness itself
    /// afterwards: a box split off by lightness alone would come back as a
    /// copy of its neighbour, and the palette as five reds.
    Hue,
}

/// Split the samples into at most `count` boxes of similar colours.
///
/// Median cut: split the widest box along its widest axis, over and over.
/// Deterministic all the way down, which is what lets a test pin the answer.
pub(crate) fn median_cut(samples: Vec<Oklab>, count: usize, axes: Axes) -> Vec<Vec<Oklab>> {
    if samples.is_empty() {
        return Vec::new();
    }
    let mut boxes = vec![samples];
    while boxes.len() < count {
        let widest = boxes
            .iter()
            .enumerate()
            .filter(|(_, box_)| box_.len() > 1 && spread(box_, axes) > FLAT)
            .max_by(|(_, a), (_, b)| {
                spread(a, axes)
                    .partial_cmp(&spread(b, axes))
                    .unwrap_or(std::cmp::Ordering::Equal)
            })
            .map(|(index, _)| index);

        // ⚠️ Nothing left with any variation in it. A flat image has one
        // colour, and splitting it further returns the same colour several
        // times — which is what happened while the only stopping condition was
        // a box of one sample: thousands of identical pixels are not one
        // sample, so the cut went on halving them into identical pairs.
        let Some(widest) = widest else { break };

        let split = cut(boxes.swap_remove(widest), axes);
        boxes.push(split.0);
        boxes.push(split.1);
    }
    boxes
}

/// How far apart the extremes of a box are, on its widest axis.
fn spread(box_: &[Oklab], axes: Axes) -> f32 {
    widths(box_, axes).into_iter().fold(0.0, f32::max)
}

/// The width of a box on each axis; an axis the cut may not use counts as flat.
fn widths(box_: &[Oklab], axes: Axes) -> [f32; 3] {
    let (l, a, b) = extents(box_);
    let lightness = match axes {
        Axes::All => l.1 - l.0,
        Axes::Hue => 0.0,
    };
    [lightness, a.1 - a.0, b.1 - b.0]
}

fn extents(box_: &[Oklab]) -> ((f32, f32), (f32, f32), (f32, f32)) {
    let mut l = (f32::MAX, f32::MIN);
    let mut a = (f32::MAX, f32::MIN);
    let mut b = (f32::MAX, f32::MIN);

    for colour in box_ {
        l = (l.0.min(colour.l), l.1.max(colour.l));
        a = (a.0.min(colour.a), a.1.max(colour.a));
        b = (b.0.min(colour.b), b.1.max(colour.b));
    }
    (l, a, b)
}

/// Split a box in two, at the widest gap along its widest axis.
///
/// ⚠️ At the **gap**, not at the median, and the difference is the whole
/// result. Textbook median cut halves by population, which with three colours
/// in the picture and three asked for tears one cluster down the middle and
/// averages each half with its neighbour: red, blue and yellow came back as
/// blue, orange and a muddy pink. Later cuts normally repair that, and there
/// are no later cuts when the count is already reached.
///
/// Splitting where the samples are furthest apart respects the clusters that
/// are actually there, and is just as deterministic.
fn cut(mut box_: Vec<Oklab>, axes: Axes) -> (Vec<Oklab>, Vec<Oklab>) {
    let widths = widths(&box_, axes);

    let axis = widths
        .iter()
        .enumerate()
        .max_by(|(_, x), (_, y)| x.partial_cmp(y).unwrap_or(std::cmp::Ordering::Equal))
        .map(|(index, _)| index)
        .unwrap_or(0);

    let key = |colour: &Oklab| match axis {
        0 => colour.l,
        1 => colour.a,
        _ => colour.b,
    };
    box_.sort_by(|x, y| {
        key(x)
            .partial_cmp(&key(y))
            .unwrap_or(std::cmp::Ordering::Equal)
    });

    // The largest step between neighbours, which is where one cluster ends and
    // the next begins. Never at 0, so both sides keep at least one sample.
    let at = (1..box_.len())
        .max_by(|x, y| {
            let gap = |index: usize| key(&box_[index]) - key(&box_[index - 1]);
            gap(*x)
                .partial_cmp(&gap(*y))
                .unwrap_or(std::cmp::Ordering::Equal)
        })
        .unwrap_or(box_.len() / 2)
        .max(1);

    let tail = box_.split_off(at);
    (box_, tail)
}

/// Just the thumbnail's bytes, decoded from a path.
/// A small PNG of the image, as bytes.
///
/// ⚠️ **Bytes, not a `data:` URI.** Base64 costs a third more on the wire and a
/// third more on disk, and a cache has no reason to pay it twice. Whoever puts
/// it in front of a webview encodes it there, once.
pub fn thumbnail_bytes(path: &Path) -> Result<Vec<u8>> {
    let image = image::open(path).map_err(|error| Error::Unreadable {
        path: path.display().to_string(),
        detail: error.to_string(),
    })?;

    let small = image.resize(THUMB_WIDTH, THUMB_WIDTH, FilterType::Triangle);
    let mut bytes = std::io::Cursor::new(Vec::new());
    small
        .write_to(&mut bytes, image::ImageFormat::Png)
        .map_err(|error| Error::Unreadable {
            path: path.display().to_string(),
            detail: error.to_string(),
        })?;
    Ok(bytes.into_inner())
}
