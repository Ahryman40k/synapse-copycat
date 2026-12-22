//! An ambience: three channels, each fed by its own source.
//!
//! The reason this exists rather than a list of modes. A mode like "music" or
//! "circadian" owns the whole picture, so two of them cannot both be on and
//! something has to arbitrate. Split the picture into what actually varies —
//! **colour**, **motion**, **brightness** — and the conflict disappears: the
//! wallpaper can decide the hue while audio decides the movement and the hour
//! decides how bright it all is. Nothing has to win, because they are not
//! asking for the same thing.
//!
//! The composition is one line, and it is the whole idea:
//!
//! ```text
//! pixel(x, y, t) = colour(x, y, t) × motion(x, y, t) × brightness(t)
//! ```
//!
//! Colour says *what* hue, motion says *where* the light is at this instant as
//! a 0..1 intensity, brightness says *how much* overall.
//!
//! ⚠️ This is why the engine paints instead of asking the device for an effect.
//! A hardware effect like `setSpectrum` owns colour **and** motion together —
//! there is no way to keep its movement and impose the wallpaper's hue. Channel
//! composition is only possible frame by frame, which is what it costs.
//!
//! Pure throughout: no clock, no bus, no device. Time arrives as a parameter so
//! a test can ask for any instant it likes.
//!
//! **Over the wire**, each source is an object tagged by `type`, the same shape
//! `CapabilityRequest` already uses:
//!
//! ```json
//! { "colour":     { "type": "fixed", "rgb": "#00ff00" },
//!   "motion":     { "type": "wave", "lapsPerSecond": 0.5, "width": 0.2 },
//!   "brightness": { "type": "circadian", "day": 1.0, "night": 0.2 } }
//! ```
//!
//! Tagged rather than positional, so adding a source is an addition on both
//! sides rather than a renumbering; camelCase because the other side is
//! TypeScript; and `Duration` never appears — serde would write it as a
//! `{ secs, nanos }` pair, which is not a thing anyone wants to type.

use std::time::Duration;

use serde::{Deserialize, Serialize};

use super::frame::{Frame, Geometry, Rgb};
use super::reaction::{Press, Reaction};

/// The instant a frame is being composed for.
///
/// `elapsed` drives motion; `day_fraction` drives anything that follows the
/// hour. Both are given rather than read, so composing is reproducible — the
/// same tick always yields the same frame.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Tick {
    /// Since the ambience started.
    pub elapsed: Duration,
    /// Midnight is 0.0, noon 0.5, the following midnight 1.0.
    pub day_fraction: f32,
}

impl Tick {
    pub fn at(seconds: f32) -> Self {
        Self {
            elapsed: Duration::from_secs_f32(seconds),
            day_fraction: 0.5,
        }
    }
}

/// Where the hue comes from.
///
/// ⚠️ Not `Copy`, unlike the other two channels: `Palette` carries a `Vec`.
/// That is what makes `Ambience` non-`Copy` too, and the reason a handful of
/// call sites clone where they used to copy.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum ColourSource {
    /// A handful of colours, spread along the device and blended between.
    ///
    /// ⚠️ **The only colour source there is.** A fixed colour is a palette of
    /// one; a rainbow is a palette of the six corners its own sweep already
    /// interpolated between — `hue_to_rgb` was piecewise-linear RGB between
    /// red, yellow, green, cyan, blue and magenta, which is what `blend` does
    /// between palette entries. Three variants rendered three ways to reach
    /// the same pixels, and only one of the three paths was exercised on the
    /// edges. Build them with [`ColourSource::fixed`] and
    /// [`ColourSource::rainbow`].
    ///
    /// Parametric, so one palette reads on a 22-column keyboard, a 50-LED
    /// string and a mousemat with one LED, none of which knows the others
    /// exist. A pre-computed frame could not do that.
    ///
    /// It **wraps**: the last colour blends back into the first, so a band
    /// travelling round the device meets no seam.
    #[serde(rename_all = "camelCase")]
    Palette {
        /// In order. One colour paints everything; none paints nothing, which
        /// is refused at the boundary rather than drawn.
        colours: Vec<Rgb>,
        /// Full turns of the palette per second. 0 holds it still, which is
        /// what an image-derived palette usually wants — the mapping to the
        /// picture is the point, and drifting loses it.
        turns_per_second: f32,
        /// How many times the palette is laid across the device. 1 spreads it
        /// once end to end; 3 shows it three times; **0 paints every LED the
        /// same colour**, which is how a fixed colour and a hue that cycles
        /// without travelling are both expressed.
        ///
        /// This is what the rainbow's `spread` was, generalised: it applied to
        /// a hue sweep alone and had no equivalent for a palette, so a photo's
        /// colours could never be repeated across a wide keyboard.
        repeats: f32,
        /// Where these colours came from. **Never read when drawing** — it is
        /// the interface's, so a card can say *Rainbow* or name the photograph
        /// instead of listing six hex values.
        ///
        /// Kept apart from the colours deliberately. While one tag decided
        /// both what was drawn and what was written, the two could not
        /// disagree — and then a wallpaper palette was announced as
        /// "Rainbow", because the label had nowhere else to come from.
        #[serde(default)]
        origin: PaletteOrigin,
    },
}

/// What produced a palette. Labelling only; the engine never consults it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum PaletteOrigin {
    /// Chosen by hand, or reported by a device.
    #[default]
    Custom,
    /// A single colour the user picked.
    Solid,
    /// The hue wheel.
    Rainbow,
    /// Extracted from an image.
    #[serde(rename_all = "camelCase")]
    Wallpaper { path: String },
}

/// The six corners `hue_to_rgb` interpolated between, in wheel order.
const WHEEL: [Rgb; 6] = [
    Rgb::new(255, 0, 0),
    Rgb::new(255, 255, 0),
    Rgb::new(0, 255, 0),
    Rgb::new(0, 255, 255),
    Rgb::new(0, 0, 255),
    Rgb::new(255, 0, 255),
];

impl ColourSource {
    /// Whether two sources show the same colours from the same place —
    /// ignoring how fast they drift and how often they repeat, which are how
    /// a palette is laid out rather than which one it is.
    ///
    /// What decides whether a group was given **other colours**: a group
    /// following the show stops following when it is, and keeps following
    /// when only its drift is tuned.
    pub fn same_colours(&self, other: &Self) -> bool {
        let (
            Self::Palette {
                colours: a,
                origin: from_a,
                ..
            },
            Self::Palette {
                colours: b,
                origin: from_b,
                ..
            },
        ) = (self, other);
        a == b && from_a == from_b
    }

    /// One colour everywhere. A palette of one, which `at` short-circuits.
    pub fn fixed(rgb: Rgb) -> Self {
        Self::Palette {
            colours: vec![rgb],
            turns_per_second: 0.0,
            repeats: 0.0,
            origin: PaletteOrigin::Solid,
        }
    }

    /// The hue wheel, `spread` turns of it visible across the device at once.
    ///
    /// Identical output to the sweep this replaced, at the pixel: its six
    /// sectors were linear RGB ramps between the wheel's corners, and blending
    /// between palette entries is the same arithmetic.
    pub fn rainbow(turns_per_second: f32, spread: f32) -> Self {
        Self::Palette {
            colours: WHEEL.to_vec(),
            turns_per_second,
            repeats: spread,
            origin: PaletteOrigin::Rainbow,
        }
    }
}

/// Which way a wave travels, on the device as it is seen.
///
/// Rows run top to bottom and columns left to right, as the matrix does — so
/// `Up` moves from the last row towards the first.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Direction {
    /// What every wave did before there was a choice, and still the default:
    /// a group saved then loads unchanged.
    #[default]
    Right,
    Left,
    Up,
    Down,
    UpRight,
    UpLeft,
    DownRight,
    DownLeft,
}

impl Direction {
    /// The step across the columns and down the rows, each -1, 0 or 1.
    fn vector(self) -> (f32, f32) {
        match self {
            Self::Right => (1.0, 0.0),
            Self::Left => (-1.0, 0.0),
            Self::Up => (0.0, -1.0),
            Self::Down => (0.0, 1.0),
            Self::UpRight => (1.0, -1.0),
            Self::UpLeft => (-1.0, -1.0),
            Self::DownRight => (1.0, 1.0),
            Self::DownLeft => (-1.0, 1.0),
        }
    }
}

/// Where the movement comes from: a 0..1 intensity per pixel per instant.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum MotionSource {
    /// Everything lit, evenly. What "static" means.
    None,
    /// A band travelling along the columns.
    ///
    /// Both figures are **fractions of the device**, not columns, and that is
    /// the whole point once a group holds more than one shape. In columns, the
    /// same wave at 8 columns/second crosses a 14-column mouse in 1.75s, a
    /// 22-column keyboard in 2.75s and a 100-LED strip in 12.5s: three waves
    /// drifting apart, not one ambience. Normalised, they cross together and
    /// the band covers the same proportion of each.
    #[serde(rename_all = "camelCase")]
    Wave {
        /// Full crossings of the device per second.
        laps_per_second: f32,
        /// Width of the lit band, as a fraction of the device.
        width: f32,
        /// Absent from a wave saved before there was a choice: it went right.
        #[serde(default)]
        direction: Direction,
    },
    /// The whole matrix breathing together.
    ///
    /// Milliseconds on the wire: a `Duration` would serialise as a
    /// `{ secs, nanos }` pair, which no interface wants to build.
    #[serde(rename_all = "camelCase")]
    Pulse {
        #[serde(with = "millis")]
        period: Duration,
    },
    /// Dark until something is pressed: everything off, and the reaction
    /// channel alone lights it. What "reactive" means as a motion — the
    /// ambience's colour still decides what a press shows, when the reaction
    /// takes its colour from it.
    Reactive,
    /// Stars: LEDs lighting up and fading out at random, here and there.
    ///
    /// ⚠️ **Random, and still a pure function of the instant.** Each LED's
    /// fate in each of its cycles is a hash of where it is and which cycle it
    /// is in — no state, no generator to carry between frames. The preview
    /// draws the same sky as the device, and a frame can be asked for at any
    /// instant, as every other source can.
    #[serde(rename_all = "camelCase")]
    Starlight {
        /// The share of LEDs that are a star in any one cycle, 0..1.
        density: f32,
        /// How long one star takes to rise and fade.
        #[serde(with = "millis")]
        twinkle: Duration,
    },
}

/// Where the overall level comes from.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum BrightnessSource {
    Fixed {
        level: f32,
    },
    /// Warm and low at night, full during the day. The two levels are the
    /// user's; the curve between them is a cosine, so there is no step at the
    /// boundary — a light that jumps at a fixed hour reads as a fault.
    Circadian {
        day: f32,
        night: f32,
    },
}

/// The three channels together.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Ambience {
    pub colour: ColourSource,
    pub motion: MotionSource,
    pub brightness: BrightnessSource,
    /// What a press does, laid over the other three. Absent from an ambience
    /// that does not react — and from every group saved before there was one.
    #[serde(default)]
    pub reaction: Option<Reaction>,
}

impl Ambience {
    /// What "static, one colour" means in this model: no movement, no curve.
    pub fn still(colour: Rgb) -> Self {
        Self {
            reaction: None,
            colour: ColourSource::fixed(colour),
            motion: MotionSource::None,
            brightness: BrightnessSource::Fixed { level: 1.0 },
        }
    }

    pub fn compose(&self, geometry: Geometry, tick: Tick) -> Frame {
        self.compose_with(geometry, tick, &[])
    }

    /// The frame, with the presses the reaction channel answers. Still pure:
    /// the presses are an argument, as the instant is.
    pub fn compose_with(&self, geometry: Geometry, tick: Tick, presses: &[Press]) -> Frame {
        let mut frame = Frame::black(geometry);
        let level = self.brightness.level(tick);

        // The colour per column, the motion per pixel. Colour still varies
        // along the columns only; the motion stopped doing so once a wave
        // could go up or across and stars could land anywhere.
        //
        // Computing every pixel was the shortcut's cost, and the shortcut was
        // never measurable: a 9x22 frame is far below the noise beside the
        // round trips that carry it (`tests/frame_budget.rs`).
        let hues: Vec<Rgb> = (0..geometry.columns)
            .map(|column| self.colour.at(column, geometry, tick))
            .collect();

        for row in 0..geometry.rows {
            for (column, hue) in hues.iter().enumerate() {
                let intensity = self.motion.at(row, column as u8, geometry, tick);
                let mut pixel = hue.scaled(intensity * level);
                // Over the ambience, at the brighter of the two in each channel:
                // a wave keeps running under the presses.
                if let (Some(reaction), false) = (&self.reaction, presses.is_empty()) {
                    let strength = reaction.at(row, column as u8, geometry, presses);
                    if strength > 0.0 {
                        pixel = pixel.lighter(reaction.colour(*hue).scaled(strength * level));
                    }
                }
                frame.set(row, column as u8, pixel);
            }
        }
        frame
    }
}

impl ColourSource {
    fn at(&self, column: u8, geometry: Geometry, tick: Tick) -> Rgb {
        let Self::Palette {
            colours,
            turns_per_second,
            repeats,
            ..
        } = self;
        palette_at(colours, *turns_per_second, *repeats, column, geometry, tick)
    }
}

/// Where a column lands in a palette that wraps.
///
/// Divided by the column count and not by one less — the same reason the wave
/// is. Positions then sit at 0, 1/n … (n-1)/n, so the step from the last column
/// back to the first is like every other and the blend does not hesitate once
/// a lap.
///
/// ⚠️ The blend is linear in sRGB. Between two nearby hues — which is what an
/// image gives — that is indistinguishable from anything better. Between two
/// opposite ones it passes through grey, because the straight line between
/// them in RGB goes near the middle of the cube. Interpolating in OKLab would
/// fix it and is not written: no palette in hand needs it yet, and guessing at
/// the shape of a fix is how unused code arrives.
fn palette_at(
    colours: &[Rgb],
    turns_per_second: f32,
    repeats: f32,
    column: u8,
    geometry: Geometry,
    tick: Tick,
) -> Rgb {
    match colours.len() {
        // Refused at the boundary; drawn as black if it ever gets here, which
        // is at least visibly wrong rather than a panic.
        0 => Rgb::new(0, 0, 0),
        1 => colours[0],
        count => {
            // ⚠️ Divided by the column count, not by one less. The palette is a
            // *cycle* — the last colour blends back into the first — so column
            // zero and column N must not land on the same point, or a band
            // travelling round meets a step. The hue sweep this absorbed
            // divided by `columns - 1`, correct for a sweep that ends where it
            // stops, wrong for one that comes back round to red.
            let across = f32::from(column) / f32::from(geometry.columns.max(1));
            let drift = tick.elapsed.as_secs_f32() * turns_per_second;
            // `repeats` of 0 collapses the spatial term, so every LED shows the
            // same colour and only time moves it. That is a fixed colour, and
            // it is also a hue that cycles without travelling.
            let position = (across * repeats + drift).rem_euclid(1.0) * count as f32;

            let first = position.floor() as usize % count;
            let second = (first + 1) % count;
            blend(colours[first], colours[second], position.fract())
        }
    }
}

/// Straight-line mix of two colours, `amount` from the first to the second.
fn blend(from: Rgb, to: Rgb, amount: f32) -> Rgb {
    let mix = |a: u8, b: u8| {
        (f32::from(a) + (f32::from(b) - f32::from(a)) * amount.clamp(0.0, 1.0)).round() as u8
    };
    Rgb::new(mix(from.r, to.r), mix(from.g, to.g), mix(from.b, to.b))
}

impl MotionSource {
    fn at(self, row: u8, column: u8, geometry: Geometry, tick: Tick) -> f32 {
        match self {
            Self::None => 1.0,
            Self::Reactive => 0.0,

            Self::Wave {
                laps_per_second,
                width,
                direction,
            } => {
                let position = along(direction, row, column, geometry);
                let head = (tick.elapsed.as_secs_f32() * laps_per_second).rem_euclid(1.0);
                // Distance the short way round, so the band does not tear as it
                // wraps from the far edge back to the near one.
                let raw = (position - head).abs();
                let distance = raw.min(1.0 - raw);
                (1.0 - distance / width.max(f32::EPSILON)).clamp(0.0, 1.0)
            }

            Self::Pulse { period } => {
                let seconds = period.as_secs_f32().max(f32::EPSILON);
                let phase = tick.elapsed.as_secs_f32() / seconds;
                // Cosine rather than a triangle: a breath has no corners.
                (1.0 - (phase * std::f32::consts::TAU).cos()) / 2.0
            }

            Self::Starlight { density, twinkle } => {
                let led = (u32::from(row) << 8) | u32::from(column);
                // Each LED keeps its own clock, offset by a hash, so the sky
                // does not blink in unison at every cycle boundary.
                let offset = unit(hash(led ^ 0x9e37_79b9));
                let cycles = tick.elapsed.as_secs_f32() / twinkle.as_secs_f32().max(0.05) + offset;
                let cycle = cycles.floor();
                if unit(hash(led.wrapping_mul(0x0001_0001) ^ (cycle as i64 as u32))) >= density {
                    return 0.0;
                }
                // Rises and fades without a corner, over its one cycle.
                (cycles.fract() * std::f32::consts::PI).sin()
            }
        }
    }
}

/// Where a pixel sits along a direction, 0..1, wrapping.
///
/// Columns and rows are each divided by their count, not one less — positions
/// at 0, 1/n … (n-1)/n — so the step from the far edge back to the near one is
/// like every other and the wave does not hesitate once a lap.
///
/// **An axis the device does not have is dropped**: on a one-row strip a
/// diagonal becomes horizontal, and up or down has nothing left to travel
/// along, so the whole strip lights as the band passes — a breath, which is
/// the honest reading of a vertical wave on something flat.
fn along(direction: Direction, row: u8, column: u8, geometry: Geometry) -> f32 {
    let (mut across, mut down) = direction.vector();
    if geometry.columns <= 1 {
        across = 0.0;
    }
    if geometry.rows <= 1 {
        down = 0.0;
    }
    let steps = across.abs() + down.abs();
    if steps == 0.0 {
        return 0.0;
    }
    let x = f32::from(column) / f32::from(geometry.columns.max(1));
    let y = f32::from(row) / f32::from(geometry.rows.max(1));
    ((across * x + down * y) / steps).rem_euclid(1.0)
}

/// A 32-bit integer hash (Chris Wellons' `lowbias32`). Written the same way in
/// `compose.ts`, so the preview's sky is the device's.
fn hash(mut x: u32) -> u32 {
    x ^= x >> 16;
    x = x.wrapping_mul(0x7feb_352d);
    x ^= x >> 15;
    x = x.wrapping_mul(0x846c_a68b);
    x ^= x >> 16;
    x
}

/// A hash as 0..1.
fn unit(x: u32) -> f32 {
    (f64::from(x) / 4_294_967_296.0) as f32
}

impl BrightnessSource {
    fn level(self, tick: Tick) -> f32 {
        match self {
            Self::Fixed { level } => level.clamp(0.0, 1.0),
            Self::Circadian { day, night } => {
                // Peaks at noon, bottoms at midnight.
                let noon = (1.0 - (tick.day_fraction * std::f32::consts::TAU).cos()) / 2.0;
                (night + (day - night) * noon).clamp(0.0, 1.0)
            }
        }
    }
}

/// `Duration` as whole milliseconds, because `{ secs, nanos }` is not a shape
/// an interface should have to build.
mod millis {
    use serde::{Deserialize, Deserializer, Serialize, Serializer};
    use std::time::Duration;

    pub fn serialize<S: Serializer>(value: &Duration, s: S) -> Result<S::Ok, S::Error> {
        (value.as_millis() as u64).serialize(s)
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(d: D) -> Result<Duration, D::Error> {
        Ok(Duration::from_millis(u64::deserialize(d)?))
    }
}

/// A hue on the colour wheel, fully saturated. `turn` is 0..1.
///
/// Deliberately not the OKLCH machinery `libs/ui` uses for the interface. That
/// exists to keep text readable against a background, which is not a problem
/// LEDs have — here we want the most saturated colour the hardware can show.
/// The sweep the rainbow used to be. Kept as the oracle that proves the
/// six-corner palette reproduces it exactly — see `a_rainbow_palette_is_the_old_sweep`.
#[cfg(test)]
fn hue_to_rgb(turn: f32) -> Rgb {
    let sector = turn * 6.0;
    let rising = ((sector.rem_euclid(1.0)) * 255.0) as u8;
    let falling = 255 - rising;

    match sector as u8 % 6 {
        0 => Rgb::new(255, rising, 0),
        1 => Rgb::new(falling, 255, 0),
        2 => Rgb::new(0, 255, rising),
        3 => Rgb::new(0, falling, 255),
        4 => Rgb::new(rising, 0, 255),
        _ => Rgb::new(255, 0, falling),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn picture(path: &str, colours: &[Rgb]) -> ColourSource {
        ColourSource::Palette {
            colours: colours.to_vec(),
            turns_per_second: 0.0,
            repeats: 1.0,
            origin: PaletteOrigin::Wallpaper { path: path.into() },
        }
    }

    #[test]
    fn the_same_picture_drifting_is_the_same_colours() {
        // Tuning the drift of a group that follows the show is not choosing
        // other colours: the following must survive it.
        let still = picture("/a.jpg", &[Rgb::new(255, 0, 0)]);
        let ColourSource::Palette {
            colours, origin, ..
        } = still.clone();
        let drifting = ColourSource::Palette {
            colours,
            turns_per_second: 0.5,
            repeats: 3.0,
            origin,
        };
        assert!(still.same_colours(&drifting));
    }

    #[test]
    fn other_colours_are_other_colours() {
        let shown = picture("/a.jpg", &[Rgb::new(255, 0, 0)]);
        // Another picture, a rainbow, a fixed colour — even one that happens
        // to be the same red, since it no longer comes from the picture.
        assert!(!shown.same_colours(&picture("/b.jpg", &[Rgb::new(0, 0, 255)])));
        assert!(!shown.same_colours(&ColourSource::rainbow(0.0, 1.0)));
        assert!(!shown.same_colours(&ColourSource::fixed(Rgb::new(255, 0, 0))));
    }

    const KEYBOARD: Geometry = Geometry::new(9, 22);
    const MOUSE: Geometry = Geometry::new(1, 14);
    const SINGLE: Geometry = Geometry::new(1, 1);

    const RED: Rgb = Rgb::new(255, 0, 0);

    #[test]
    fn an_ambience_crosses_the_boundary_as_tagged_objects() {
        let ambience = Ambience {
            reaction: None,
            colour: ColourSource::rainbow(0.2, 1.0),
            motion: MotionSource::Wave {
                laps_per_second: 0.5,
                width: 0.2,
                direction: Direction::Right,
            },
            brightness: BrightnessSource::Circadian {
                day: 1.0,
                night: 0.2,
            },
        };

        let json = serde_json::to_string(&ambience).unwrap();
        assert_eq!(
            json,
            r##"{"colour":{"type":"palette","colours":["#ff0000","#ffff00","#00ff00","#00ffff","#0000ff","#ff00ff"],"turnsPerSecond":0.2,"repeats":1.0,"origin":{"kind":"rainbow"}},"##.to_owned()
                + r#""motion":{"type":"wave","lapsPerSecond":0.5,"width":0.2,"direction":"right"},"#
                + r#""brightness":{"type":"circadian","day":1.0,"night":0.2},"reaction":null}"#
        );
        assert_eq!(serde_json::from_str::<Ambience>(&json).unwrap(), ambience);
    }

    #[test]
    fn an_older_save_without_an_origin_still_loads() {
        // `origin` arrived with the collapse; every group written before it has
        // a palette without one. `#[serde(default)]` is what keeps those files
        // readable, and losing it would refuse the whole file, not one group.
        let json =
            r##"{"type":"palette","colours":["#ff0000"],"turnsPerSecond":0.0,"repeats":1.0}"##;
        let parsed: ColourSource = serde_json::from_str(json).unwrap();

        let ColourSource::Palette { origin, .. } = &parsed;
        assert_eq!(*origin, PaletteOrigin::Custom);
    }

    #[test]
    fn a_pulse_is_milliseconds_not_a_pair_of_numbers() {
        let ambience = Ambience {
            motion: MotionSource::Pulse {
                period: Duration::from_millis(2500),
            },
            ..Ambience::still(RED)
        };

        let json = serde_json::to_string(&ambience.motion).unwrap();
        assert_eq!(json, r#"{"type":"pulse","period":2500}"#);
        assert_eq!(
            serde_json::from_str::<MotionSource>(&json).unwrap(),
            ambience.motion
        );
    }

    #[test]
    fn a_still_ambience_paints_one_colour_everywhere() {
        let frame = Ambience::still(RED).compose(KEYBOARD, Tick::at(0.0));

        for row in 0..9 {
            assert!(frame.row(row).iter().all(|pixel| *pixel == RED));
        }
    }

    #[test]
    fn a_still_ambience_does_not_move() {
        let ambience = Ambience::still(RED);

        // Nothing to redraw between two instants — every row stays clean, which
        // is what makes a static ambience cost nothing to hold.
        let first = ambience.compose(KEYBOARD, Tick::at(0.0));
        let later = ambience.compose(KEYBOARD, Tick::at(9.5));
        assert!(later.rows_differing_from(&first).is_empty());
    }

    #[test]
    fn brightness_dims_without_touching_the_hue() {
        let ambience = Ambience {
            brightness: BrightnessSource::Fixed { level: 0.5 },
            ..Ambience::still(RED)
        };

        assert_eq!(
            ambience.compose(MOUSE, Tick::at(0.0)).get(0, 0),
            Rgb::new(128, 0, 0)
        );
    }

    #[test]
    fn circadian_is_lowest_at_midnight_and_highest_at_noon() {
        let ambience = Ambience {
            brightness: BrightnessSource::Circadian {
                day: 1.0,
                night: 0.2,
            },
            ..Ambience::still(Rgb::new(100, 100, 100))
        };
        let level = |day_fraction| {
            ambience
                .compose(
                    SINGLE,
                    Tick {
                        elapsed: Duration::ZERO,
                        day_fraction,
                    },
                )
                .get(0, 0)
                .r
        };

        assert_eq!(level(0.0), 20); // midnight
        assert_eq!(level(0.5), 100); // noon
                                     // And no step between them: dusk sits in the middle, not on one side.
        let dusk = level(0.75);
        assert!(dusk > 20 && dusk < 100, "dusk was {dusk}");
    }

    /// One crossing a second, a band covering a fifth of whatever it is on.
    const CROSSING: MotionSource = MotionSource::Wave {
        laps_per_second: 1.0,
        width: 0.2,
        direction: Direction::Right,
    };

    fn wave(direction: Direction) -> Ambience {
        Ambience {
            motion: MotionSource::Wave {
                laps_per_second: 1.0,
                width: 0.2,
                direction,
            },
            ..Ambience::still(RED)
        }
    }

    /// The pixels lit at an instant, as (row, column).
    fn lit(frame: &Frame, geometry: Geometry) -> Vec<(u8, u8)> {
        let mut found = Vec::new();
        for row in 0..geometry.rows {
            for column in 0..geometry.columns {
                if frame.get(row, column) != Rgb::BLACK {
                    found.push((row, column));
                }
            }
        }
        found
    }

    /// The brightest pixels at an instant — the middle of the band.
    fn brightest(frame: &Frame, geometry: Geometry) -> Vec<(u8, u8)> {
        let peak = (0..geometry.rows)
            .flat_map(|row| (0..geometry.columns).map(move |column| (row, column)))
            .map(|(row, column)| frame.get(row, column).r)
            .max()
            .unwrap_or(0);
        let mut found = Vec::new();
        for row in 0..geometry.rows {
            for column in 0..geometry.columns {
                if peak > 0 && frame.get(row, column).r == peak {
                    found.push((row, column));
                }
            }
        }
        found
    }

    #[test]
    fn a_wave_saved_before_directions_still_goes_right() {
        let json = r#"{"type":"wave","lapsPerSecond":0.5,"width":0.2}"#;
        let parsed: MotionSource = serde_json::from_str(json).unwrap();
        assert!(matches!(
            parsed,
            MotionSource::Wave {
                direction: Direction::Right,
                ..
            }
        ));
    }

    #[test]
    fn a_wave_goes_where_it_is_pointed() {
        // A quarter of a lap in, on an 8x8 grid: the middle of the band is a
        // quarter of the way from the edge it started at.
        let quarter = Tick::at(0.25);
        let grid = Geometry::new(8, 8);
        let middle = |direction| brightest(&wave(direction).compose(grid, quarter), grid);

        assert!(middle(Direction::Right).iter().all(|(_, c)| *c == 2));
        assert!(middle(Direction::Left).iter().all(|(_, c)| *c == 6));
        assert!(middle(Direction::Down).iter().all(|(r, _)| *r == 2));
        assert!(middle(Direction::Up).iter().all(|(r, _)| *r == 6));
        assert_eq!(middle(Direction::Right).len(), 8, "a whole column");
        assert_eq!(middle(Direction::Down).len(), 8, "a whole row");
    }

    #[test]
    fn a_diagonal_wave_lights_a_diagonal() {
        let grid = Geometry::new(8, 8);
        let middle = brightest(
            &wave(Direction::DownRight).compose(grid, Tick::at(0.25)),
            grid,
        );
        // A quarter of the diagonal's length: row + column is 4 everywhere.
        assert!(!middle.is_empty());
        assert!(middle.iter().all(|(r, c)| r + c == 4), "{middle:?}");

        let middle = brightest(
            &wave(Direction::UpRight).compose(grid, Tick::at(0.25)),
            grid,
        );
        // Up and right: column - row is constant instead.
        let differences: std::collections::BTreeSet<i16> = middle
            .iter()
            .map(|(r, c)| i16::from(*c) - i16::from(*r))
            .collect();
        assert_eq!(differences.len(), 1, "{middle:?}");
    }

    #[test]
    fn on_a_strip_a_diagonal_is_horizontal_and_a_vertical_wave_breathes() {
        let strip = Geometry::new(1, 20);
        let at = Tick::at(0.3);
        assert_eq!(
            wave(Direction::DownRight).compose(strip, at),
            wave(Direction::Right).compose(strip, at),
        );

        // Nothing to travel along: the strip is uniformly lit or dark.
        for seconds in [0.0, 0.1, 0.5] {
            let frame = wave(Direction::Up).compose(strip, Tick::at(seconds));
            let first = frame.get(0, 0);
            assert!((0..20).all(|c| frame.get(0, c) == first), "at {seconds}s");
        }
    }

    fn stars(density: f32) -> Ambience {
        Ambience {
            motion: MotionSource::Starlight {
                density,
                twinkle: Duration::from_millis(1000),
            },
            ..Ambience::still(RED)
        }
    }

    #[test]
    fn starlight_lights_some_leds_and_not_others() {
        let grid = Geometry::new(9, 22);
        let frame = stars(0.3).compose(grid, Tick::at(3.7));
        let on = lit(&frame, grid).len();
        // Of 198 LEDs, roughly a third are stars, and only part of those are
        // bright at any one moment — certainly neither none nor all.
        assert!(on > 10 && on < 120, "{on} lit");
    }

    #[test]
    fn no_density_is_no_stars() {
        let grid = Geometry::new(9, 22);
        assert!(lit(&stars(0.0).compose(grid, Tick::at(1.3)), grid).is_empty());
    }

    #[test]
    fn the_sky_is_the_same_whenever_it_is_asked_for() {
        // No state: the frame for an instant is the frame for that instant.
        let grid = Geometry::new(9, 22);
        assert_eq!(
            stars(0.4).compose(grid, Tick::at(12.34)),
            stars(0.4).compose(grid, Tick::at(12.34)),
        );
        assert_ne!(
            stars(0.4).compose(grid, Tick::at(12.34)),
            stars(0.4).compose(grid, Tick::at(12.84)),
            "and it does change"
        );
    }

    #[test]
    fn starlight_crosses_the_boundary_in_milliseconds() {
        let json = r#"{"type":"starlight","density":0.3,"twinkle":1500}"#;
        let parsed: MotionSource = serde_json::from_str(json).unwrap();
        assert_eq!(
            parsed,
            MotionSource::Starlight {
                density: 0.3,
                twinkle: Duration::from_millis(1500),
            }
        );
    }

    #[test]
    fn the_hash_matches_its_typescript_twin() {
        // The same figures are asserted in compose.spec.ts.
        assert_eq!(hash(0), 0);
        assert_eq!(hash(1), 1_753_845_952);
        assert_eq!(hash(0x0102), hash(0x0102));
    }

    #[test]
    fn a_wave_lights_one_place_and_leaves_the_rest_dark() {
        let ambience = Ambience {
            motion: CROSSING,
            ..Ambience::still(RED)
        };

        let frame = ambience.compose(MOUSE, Tick::at(0.0));
        assert_eq!(frame.get(0, 0), RED, "the head starts at the near edge");
        assert_eq!(frame.get(0, 7), Rgb::BLACK, "the far side is dark");
    }

    #[test]
    fn a_wave_travels() {
        let ambience = Ambience {
            motion: CROSSING,
            ..Ambience::still(RED)
        };

        // Half a lap: the head is at the middle and the edge it left is dark.
        let later = ambience.compose(MOUSE, Tick::at(0.5));
        assert_eq!(later.get(0, 7), RED);
        assert_eq!(later.get(0, 0), Rgb::BLACK);
    }

    #[test]
    fn a_wave_wraps_without_tearing() {
        let ambience = Ambience {
            motion: CROSSING,
            ..Ambience::still(RED)
        };

        // Head just short of a full lap: the first column is its neighbour
        // going the short way round, so it must be lit. Measuring the distance
        // the long way would leave a dark seam once per lap.
        let frame = ambience.compose(MOUSE, Tick::at(0.95));
        assert!(frame.get(0, 0).r > 0, "the seam is dark");
    }

    /// The reason the wave is measured in fractions rather than columns.
    ///
    /// A group holds whatever the user puts in it — a keyboard, a mouse, a
    /// light strip — and one ambience across them has to look like one
    /// ambience. In columns it would not: the same 8 columns/second crosses a
    /// 14-column mouse in 1.75s and a 22-column keyboard in 2.75s, and the two
    /// drift apart within seconds.
    #[test]
    fn one_wave_reaches_the_same_place_on_devices_of_different_sizes() {
        let ambience = Ambience {
            motion: CROSSING,
            ..Ambience::still(RED)
        };

        // Where the brightest column sits, as a fraction of the device.
        let head_of = |geometry: Geometry, at: f32| {
            let frame = ambience.compose(geometry, Tick::at(at));
            let brightest = (0..geometry.columns)
                .max_by_key(|column| frame.get(0, *column).r)
                .unwrap();
            f32::from(brightest) / f32::from(geometry.columns)
        };

        for moment in [0.0, 0.25, 0.5, 0.75] {
            let mouse = head_of(MOUSE, moment);
            let keyboard = head_of(KEYBOARD, moment);
            // Within one column of the coarser device, which is as close as
            // two different resolutions can agree.
            assert!(
                (mouse - keyboard).abs() < 1.0 / 14.0,
                "at {moment}s the mouse is at {mouse} and the keyboard at {keyboard}"
            );
        }
    }

    #[test]
    fn a_pulse_breathes_between_dark_and_full() {
        let ambience = Ambience {
            motion: MotionSource::Pulse {
                period: Duration::from_secs(2),
            },
            ..Ambience::still(RED)
        };
        let red_at = |t| ambience.compose(SINGLE, Tick::at(t)).get(0, 0).r;

        assert_eq!(red_at(0.0), 0, "starts dark");
        assert_eq!(red_at(1.0), 255, "full at half a period");
        assert_eq!(red_at(2.0), 0, "dark again after a full one");
    }

    #[test]
    fn a_rainbow_spreads_across_the_matrix() {
        let ambience = Ambience {
            colour: ColourSource::rainbow(0.0, 1.0),
            ..Ambience::still(RED)
        };

        let frame = ambience.compose(MOUSE, Tick::at(0.0));
        assert_ne!(
            frame.get(0, 0),
            frame.get(0, 7),
            "a spread rainbow cannot be one colour"
        );
    }

    #[test]
    fn the_channels_compose_rather_than_override() {
        // The point of the whole model: hue from one source, movement from a
        // second, level from a third, all at once.
        let ambience = Ambience {
            reaction: None,
            colour: ColourSource::rainbow(0.2, 1.0),
            motion: MotionSource::Wave {
                laps_per_second: 0.5,
                width: 0.15,
                direction: Direction::Right,
            },
            brightness: BrightnessSource::Fixed { level: 0.5 },
        };

        let frame = ambience.compose(KEYBOARD, Tick::at(1.0));
        let lit: Vec<Rgb> = (0..22)
            .map(|column| frame.get(0, column))
            .filter(|pixel| *pixel != Rgb::BLACK)
            .collect();

        assert!(!lit.is_empty(), "the wave lit nothing");
        assert!(
            lit.len() < 22,
            "the wave lit everything, so it is not a wave"
        );
        // Halved by brightness, so nothing reaches full even at the head.
        assert!(lit.iter().all(|p| p.r <= 128 && p.g <= 128 && p.b <= 128));
    }

    #[test]
    fn a_single_led_still_gets_a_colour() {
        // A Goliathus is 1x1. A rainbow across it has nowhere to spread, and
        // dividing by `columns - 1` must not blow up.
        let ambience = Ambience {
            colour: ColourSource::rainbow(1.0, 1.0),
            ..Ambience::still(RED)
        };

        assert_ne!(
            ambience.compose(SINGLE, Tick::at(0.25)).get(0, 0),
            Rgb::BLACK
        );
    }

    // ── palette ──────────────────────────────────────────────────────────────

    const BLUE: Rgb = Rgb::new(0, 0, 255);

    fn palette(colours: &[Rgb]) -> Ambience {
        Ambience {
            reaction: None,
            colour: ColourSource::Palette {
                colours: colours.to_vec(),
                turns_per_second: 0.0,
                repeats: 1.0,
                origin: PaletteOrigin::Custom,
            },
            motion: MotionSource::None,
            brightness: BrightnessSource::Fixed { level: 1.0 },
        }
    }

    #[test]
    fn paints_a_single_palette_colour_everywhere() {
        let frame = palette(&[RED]).compose(Geometry::new(1, 8), Tick::at(0.0));

        for column in 0..8 {
            assert_eq!(frame.get(0, column), RED);
        }
    }

    #[test]
    fn spreads_a_palette_along_the_columns() {
        // Two colours over eight columns: the first is pure at column 0, and
        // the middle of the run is where the second is pure.
        let frame = palette(&[RED, BLUE]).compose(Geometry::new(1, 8), Tick::at(0.0));

        assert_eq!(frame.get(0, 0), RED);
        assert_eq!(frame.get(0, 4), BLUE);
    }

    #[test]
    fn blends_between_palette_colours() {
        // A quarter of the way is halfway from the first to the second.
        let frame = palette(&[RED, BLUE]).compose(Geometry::new(1, 8), Tick::at(0.0));
        let middle = frame.get(0, 2);

        assert!(middle.r > 100 && middle.r < 160, "{middle:?}");
        assert!(middle.b > 100 && middle.b < 160, "{middle:?}");
    }

    #[test]
    fn wraps_the_palette_without_a_seam() {
        // The last column is on its way back to the first colour, not stranded
        // on the last one — otherwise a band travelling round meets a step.
        let frame = palette(&[RED, BLUE]).compose(Geometry::new(1, 8), Tick::at(0.0));
        let last = frame.get(0, 7);

        assert!(
            last.r > 0,
            "the wrap never returns towards the first colour"
        );
        assert!(last.b > 0, "the wrap left the last colour too early");
    }

    #[test]
    fn holds_a_palette_still_at_zero_turns() {
        let ambience = palette(&[RED, BLUE]);
        let geometry = Geometry::new(1, 8);

        assert_eq!(
            ambience.compose(geometry, Tick::at(0.0)),
            ambience.compose(geometry, Tick::at(9.5))
        );
    }

    #[test]
    fn drifts_a_palette_when_asked() {
        let ambience = Ambience {
            colour: ColourSource::Palette {
                colours: vec![RED, BLUE],
                turns_per_second: 0.5,
                repeats: 1.0,
                origin: PaletteOrigin::Custom,
            },
            ..palette(&[RED, BLUE])
        };
        let geometry = Geometry::new(1, 8);

        assert_ne!(
            ambience.compose(geometry, Tick::at(0.0)),
            ambience.compose(geometry, Tick::at(1.0))
        );
    }

    #[test]
    fn a_rainbow_palette_is_the_old_sweep() {
        // ⚠️ The whole justification for collapsing three sources into one.
        // `hue_to_rgb` interpolated linearly in RGB between the six corners of
        // the wheel; blending between palette entries is the same arithmetic.
        // If this ever fails, the collapse was not free and the rainbow needs
        // its own source back.
        let geometry = Geometry::new(1, 60);
        let rainbow = ColourSource::rainbow(0.0, 1.0);

        for column in 0..60u8 {
            let ours = rainbow.at(column, geometry, Tick::at(0.0));
            let sweep = hue_to_rgb(f32::from(column) / 60.0);

            // One unit of rounding: the old path multiplied a fraction by 255,
            // this one interpolates between two endpoints that are already 255.
            let close = |a: u8, b: u8| a.abs_diff(b) <= 1;
            assert!(
                close(ours.r, sweep.r) && close(ours.g, sweep.g) && close(ours.b, sweep.b),
                "column {column}: palette {ours:?} against sweep {sweep:?}"
            );
        }
    }

    #[test]
    fn a_fixed_colour_is_a_palette_of_one() {
        let geometry = Geometry::new(2, 9);
        let source = ColourSource::fixed(RED);

        for row in 0..2u8 {
            for column in 0..9u8 {
                assert_eq!(
                    source.at(column, geometry, Tick::at(3.7)),
                    RED,
                    "{row},{column}"
                );
            }
        }
    }

    #[test]
    fn no_repeats_paints_every_led_the_same() {
        // What `spread: 0` meant, generalised to any palette: the spatial term
        // collapses and only time moves the colour.
        let geometry = Geometry::new(1, 12);
        let source = ColourSource::rainbow(0.25, 0.0);
        let at = |column| source.at(column, geometry, Tick::at(1.0));

        let first = at(0);
        for column in 1..12u8 {
            assert_eq!(at(column), first, "column {column} drifted from the rest");
        }
        assert_ne!(
            first,
            source.at(0, geometry, Tick::at(3.0)),
            "it never moved"
        );
    }

    #[test]
    fn repeats_lay_the_palette_down_more_than_once() {
        // Twice across the device means column 0 and the halfway column agree.
        let geometry = Geometry::new(1, 20);
        let source = ColourSource::Palette {
            colours: vec![RED, BLUE],
            turns_per_second: 0.0,
            repeats: 2.0,
            origin: PaletteOrigin::Custom,
        };

        assert_eq!(
            source.at(0, geometry, Tick::at(0.0)),
            source.at(10, geometry, Tick::at(0.0))
        );
    }

    #[test]
    fn the_origin_never_reaches_the_pixels() {
        // Labelling only. Two palettes that differ solely in provenance must be
        // indistinguishable on a device, or the split has not been made.
        let geometry = Geometry::new(1, 14);
        let colours = vec![RED, BLUE];
        let of = |origin| ColourSource::Palette {
            colours: colours.clone(),
            turns_per_second: 0.5,
            repeats: 1.0,
            origin,
        };

        for column in 0..14u8 {
            assert_eq!(
                of(PaletteOrigin::Custom).at(column, geometry, Tick::at(2.0)),
                of(PaletteOrigin::Wallpaper {
                    path: "/tmp/a.jpg".into()
                })
                .at(column, geometry, Tick::at(2.0)),
            );
        }
    }

    #[test]
    fn still_gives_a_single_cell_a_palette_colour() {
        // A Goliathus is one LED, and dividing by the column count must not
        // leave it black.
        let frame = palette(&[RED, BLUE]).compose(Geometry::new(1, 1), Tick::at(0.0));

        assert_ne!(frame.get(0, 0), Rgb::new(0, 0, 0));
    }

    #[test]
    fn composes_a_palette_with_the_other_channels() {
        // The point of the source: it is a colour, so every motion and every
        // brightness still applies to it.
        let ambience = Ambience {
            reaction: None,
            colour: ColourSource::Palette {
                colours: vec![RED, BLUE],
                turns_per_second: 0.0,
                repeats: 1.0,
                origin: PaletteOrigin::Custom,
            },
            motion: MotionSource::Wave {
                laps_per_second: 1.0,
                width: 0.2,
                direction: Direction::Right,
            },
            brightness: BrightnessSource::Fixed { level: 0.5 },
        };
        let frame = ambience.compose(Geometry::new(1, 14), Tick::at(0.0));

        let lit: Vec<Rgb> = (0..14)
            .map(|column| frame.get(0, column))
            .filter(|colour| *colour != Rgb::new(0, 0, 0))
            .collect();

        assert!(!lit.is_empty(), "the wave put out the whole palette");
        assert!(lit.len() < 14, "the wave lit everything");
        for colour in lit {
            let brightest = colour.r.max(colour.g).max(colour.b);
            assert!(brightest <= 128, "brightness did not halve it: {colour:?}");
        }
    }
}
