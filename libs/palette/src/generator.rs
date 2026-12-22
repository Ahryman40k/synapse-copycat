//! Several ways to turn an image's samples into a palette, behind one factory.
//!
//! **Why more than one.** The first generator answered "which colours are in
//! this picture", faithfully — and a faithful answer about a misty landscape is
//! five greys. That is right for a swatch list and wrong for lights: an LED
//! fed a grey shows a dim white, and a strip of five of them shows nothing.
//! What the lights want is "which *hues* does this picture have", each one
//! as colourful as the hardware can make it.
//!
//! The styles are kept side by side rather than the old one replaced, because
//! which is best is a matter of taste that only shows on real pictures — the
//! `compare` example renders all of them over a folder to judge by eye.
//!
//! All three share the same splitting cut (`extract.rs`) and differ in two
//! places only: **which samples are cut**, and **what colour stands for a box**.

use std::str::FromStr;

use crate::extract::{median_cut, Axes};
use crate::oklab::{self, Oklab};

/// Bumped whenever any style's output changes for the same picture — a
/// threshold tuned, a step added. A palette stored under another version was
/// made by a generator that no longer exists, and is made again.
pub const VERSION: u32 = 1;

/// Which generator. The names are what a setting or a command line spells.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Style {
    /// The colours that are there, each box by its mean. Pale on soft pictures,
    /// because a mean is always less colourful than what it averages.
    Faithful,
    /// The hues that are there: greys, near-blacks and near-whites are left
    /// out of the cut, and a box is represented by its colourful end rather
    /// than its mean. Still the picture's own colours, just its liveliest.
    Chromatic,
    /// Chromatic, then pushed to the edge of what sRGB can show, at a
    /// lightness an LED renders well. Made for lights.
    #[default]
    Vivid,
}

impl Style {
    pub const ALL: [Style; 3] = [Style::Faithful, Style::Chromatic, Style::Vivid];

    pub fn name(self) -> &'static str {
        match self {
            Style::Faithful => "faithful",
            Style::Chromatic => "chromatic",
            Style::Vivid => "vivid",
        }
    }
}

impl FromStr for Style {
    type Err = String;

    fn from_str(name: &str) -> Result<Self, Self::Err> {
        Style::ALL
            .into_iter()
            .find(|style| style.name() == name)
            .ok_or_else(|| format!("no palette style called {name:?}"))
    }
}

/// Samples in, colours out — in no particular order; the caller sorts.
pub trait Generator {
    fn generate(&self, samples: &[Oklab], count: usize) -> Vec<Oklab>;
}

/// The factory: one generator per style.
pub fn generator(style: Style) -> Box<dyn Generator> {
    match style {
        Style::Faithful => Box::new(Faithful),
        Style::Chromatic => Box::new(Chromatic),
        Style::Vivid => Box::new(Vivid),
    }
}

// ─── Faithful ────────────────────────────────────────────────────────────────

struct Faithful;

impl Generator for Faithful {
    fn generate(&self, samples: &[Oklab], count: usize) -> Vec<Oklab> {
        median_cut(samples.to_vec(), count, Axes::All)
            .iter()
            .map(|box_| mean(box_))
            .collect()
    }
}

// ─── Chromatic ───────────────────────────────────────────────────────────────

/// Below this chroma a sample is a grey as far as a palette is concerned.
/// In OKLab a fully saturated sRGB colour sits between 0.13 (blue-ish
/// extremes aside) and 0.32, so this is a faint tint at most — and a tint is
/// worth keeping: a moody picture's whole colour can live at 0.03–0.05.
const GREY: f32 = 0.03;

/// Lightness outside this band carries no usable hue: shadows and highlights
/// are where noise and clipping put colours that are not really there.
const USABLE_LIGHTNESS: std::ops::RangeInclusive<f32> = 0.2..=0.95;

/// Fewer colourful samples than this share of the picture, and it is treated
/// as having no colour to speak of — a black-and-white photograph with a
/// stray tinted pixel must not come back as one loud hue.
///
/// ⚠️ Small on purpose. A dark landscape with a red tower and a blue planet
/// in it is 1.5 % colour by area, and those two are exactly what the lights
/// should show; at 2 % it was taken for a grey picture and came back grey.
/// A real black-and-white photograph sits near zero chroma everywhere.
const ENOUGH_COLOUR: f32 = 0.005;

/// Which part of a box stands for it, by chroma: not the mean, which cancels
/// out, and not the very top, which is the noisiest pixel in the box.
const CHROMA_PERCENTILE: f32 = 0.8;

struct Chromatic;

impl Generator for Chromatic {
    fn generate(&self, samples: &[Oklab], count: usize) -> Vec<Oklab> {
        chromatic(samples, count, Axes::All)
    }
}

/// The colourful samples, cut along the given axes, each box by its liveliest.
fn chromatic(samples: &[Oklab], count: usize, axes: Axes) -> Vec<Oklab> {
    {
        let colourful: Vec<Oklab> = samples
            .iter()
            .copied()
            .filter(|sample| oklab::chroma(*sample) >= GREY && USABLE_LIGHTNESS.contains(&sample.l))
            .collect();

        // ⚠️ A picture without colour keeps the faithful answer: greys are
        // what it has, and inventing a hue would be worse than showing them.
        if (colourful.len() as f32) < samples.len() as f32 * ENOUGH_COLOUR {
            return Faithful.generate(samples, count);
        }

        median_cut(colourful, count, axes)
            .iter()
            .map(|box_| liveliest(box_))
            .collect()
    }
}

/// A box by its hue (the mean direction, which is stable), its lightness (the
/// median, which ignores a few stray highlights) and its chroma taken high in
/// the box rather than averaged down.
fn liveliest(box_: &[Oklab]) -> Oklab {
    let centre = mean(box_);
    let direction = centre.a.hypot(centre.b);
    if direction < f32::EPSILON {
        return centre;
    }

    let mut chromas: Vec<f32> = box_.iter().map(|sample| oklab::chroma(*sample)).collect();
    chromas.sort_by(f32::total_cmp);
    let chroma = chromas[((chromas.len() - 1) as f32 * CHROMA_PERCENTILE) as usize];

    let mut lightnesses: Vec<f32> = box_.iter().map(|sample| sample.l).collect();
    lightnesses.sort_by(f32::total_cmp);
    let l = lightnesses[lightnesses.len() / 2];

    let candidate = Oklab {
        l,
        a: centre.a / direction * chroma,
        b: centre.b / direction * chroma,
    };
    // Taking the chroma from one sample and the lightness from another can
    // land outside sRGB; the edge at that hue is the closest it can be.
    if oklab::in_gamut(candidate) {
        candidate
    } else {
        oklab::most_chromatic(l, candidate.a, candidate.b)
    }
}

// ─── Vivid ───────────────────────────────────────────────────────────────────

/// The lightness band a vivid colour is held in. An LED has no "dark red" —
/// a low lightness only dims it — and near the top every hue washes towards
/// white; the middle is where hues are both bright and distinct.
const VIVID_LIGHTNESS: std::ops::RangeInclusive<f32> = 0.62..=0.8;

/// How far towards the gamut edge. All the way reads as neon on a screen;
/// slightly short of it keeps the hues apart from one another.
const VIVID_REACH: f32 = 0.92;

struct Vivid;

impl Generator for Vivid {
    fn generate(&self, samples: &[Oklab], count: usize) -> Vec<Oklab> {
        // Cut on hue alone: the lightness is about to be set here, so two
        // boxes that differed only by it would come back as the same colour.
        chromatic(samples, count, Axes::Hue)
            .into_iter()
            .map(|colour| {
                // A grey stays a grey: it has no hue to push, and giving it
                // one would be a colour the picture never had.
                if oklab::chroma(colour) < GREY {
                    return colour;
                }
                let l = colour
                    .l
                    .clamp(*VIVID_LIGHTNESS.start(), *VIVID_LIGHTNESS.end());
                let edge = oklab::most_chromatic(l, colour.a, colour.b);
                Oklab {
                    l,
                    a: edge.a * VIVID_REACH,
                    b: edge.b * VIVID_REACH,
                }
            })
            .collect()
    }
}

// ─── shared ──────────────────────────────────────────────────────────────────

/// The mean of a box — safe here, unlike over a whole image, because a box is
/// by construction a cluster of colours already close together.
fn mean(box_: &[Oklab]) -> Oklab {
    let count = box_.len().max(1) as f32;
    let sum = box_.iter().fold((0.0, 0.0, 0.0), |acc, colour| {
        (acc.0 + colour.l, acc.1 + colour.a, acc.2 + colour.b)
    });
    Oklab {
        l: sum.0 / count,
        a: sum.1 / count,
        b: sum.2 / count,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A soft, misty picture: mostly grey-green, with a muted teal and a
    /// muted rust in it — the kind that came back as five greys.
    fn misty() -> Vec<Oklab> {
        let mut samples = Vec::new();
        for i in 0..600 {
            let jitter = (i % 7) as f32 * 0.002;
            samples.push(oklab::from_srgb(180, 190, 182));
            samples.push(Oklab {
                l: 0.6 + jitter,
                a: -0.06,
                b: -0.02,
            }); // teal
            if i % 3 == 0 {
                samples.push(Oklab {
                    l: 0.55 + jitter,
                    a: 0.07,
                    b: 0.06,
                }); // rust
            }
        }
        samples
    }

    fn mean_chroma(colours: &[Oklab]) -> f32 {
        colours.iter().map(|c| oklab::chroma(*c)).sum::<f32>() / colours.len() as f32
    }

    #[test]
    fn names_round_trip() {
        for style in Style::ALL {
            assert_eq!(style.name().parse::<Style>(), Ok(style));
        }
        assert!("neon".parse::<Style>().is_err());
    }

    #[test]
    fn each_style_is_more_colourful_than_the_last() {
        let samples = misty();
        let [faithful, chromatic, vivid] =
            Style::ALL.map(|style| mean_chroma(&generator(style).generate(&samples, 3)));

        assert!(
            chromatic > faithful,
            "chromatic {chromatic} vs faithful {faithful}"
        );
        assert!(vivid > chromatic, "vivid {vivid} vs chromatic {chromatic}");
    }

    #[test]
    fn chromatic_leaves_the_greys_out_of_a_colourful_picture() {
        let colours = generator(Style::Chromatic).generate(&misty(), 3);
        assert!(
            colours.iter().all(|c| oklab::chroma(*c) >= GREY),
            "{colours:?}"
        );
    }

    #[test]
    fn a_picture_without_colour_stays_grey() {
        let greys: Vec<Oklab> = (0..500)
            .map(|i| {
                oklab::from_srgb(
                    40 + (i % 200) as u8,
                    40 + (i % 200) as u8,
                    40 + (i % 200) as u8,
                )
            })
            .collect();

        for style in Style::ALL {
            let colours = generator(style).generate(&greys, 4);
            assert!(!colours.is_empty(), "{style:?}");
            assert!(
                colours.iter().all(|c| oklab::chroma(*c) < GREY),
                "{style:?} invented a hue: {colours:?}"
            );
        }
    }

    #[test]
    fn vivid_stays_in_gamut_and_in_its_lightness_band() {
        for colour in generator(Style::Vivid).generate(&misty(), 3) {
            assert!(oklab::in_gamut(colour), "{colour:?}");
            assert!(VIVID_LIGHTNESS.contains(&colour.l), "{colour:?}");
        }
    }
}
