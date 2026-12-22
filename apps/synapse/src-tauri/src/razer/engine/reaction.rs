//! The fourth channel: what a press does.
//!
//! Colour, motion and brightness are functions of the instant. A reaction is a
//! function of the instant **and of the presses that came before it** — the
//! key struck half a second ago, the click on the mouse beside it. Those arrive
//! as an argument, [`Press`], so composing stays pure: the same frame for the
//! same instant and the same presses, testable without a keyboard.
//!
//! What a press does, in order:
//!
//! 1. **The struck key lights**, and fades over `key`. A device struck without
//!    a position — a mouse button, a key the map does not know — lights whole.
//! 2. **It spreads to its neighbours**: a ring opening out from the key
//!    (`Ripple`), a band running out along the row both ways (`Wave`), or
//!    everything around it at once (`Flash`) — or nothing (`None`).
//! 3. **As far as `reach` allows.** A radius stops it at that distance, on the
//!    struck device only. No radius lets it go everywhere: the rest of the
//!    group — the mousemat, the strip, which have no keys — flashes too.
//!
//! The reaction is laid over the ambience, channel by channel, at the brighter
//! of the two: a wave keeps running under the presses, and a dark ambience
//! (the `reactive` motion) shows nothing but them.

use std::time::Duration;

use serde::{Deserialize, Serialize};

use super::frame::{Geometry, Rgb};

/// Where a press landed, as seen from the device being drawn.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Struck {
    /// On this device, on the key at this row and column.
    Key { row: u8, column: u8 },
    /// On this device, somewhere without a position — a mouse button.
    Whole,
    /// On another device of the same group.
    Elsewhere,
}

/// One press, and how long ago it was.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Press {
    pub struck: Struck,
    pub age: Duration,
}

/// The reaction's colour.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ReactionColour {
    /// What the ambience's colour channel has at that place, at full strength
    /// — a press brightens what is there rather than painting over it.
    Ambience,
    /// One colour, chosen.
    Fixed { rgb: Rgb },
}

/// How a press reaches the keys around it.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Spread {
    /// The struck key only.
    None,
    /// A ring opening out from the key. `speed` in device widths per second,
    /// `width` the ring's thickness in the same unit.
    Ripple { speed: f32, width: f32 },
    /// A band running out along the row, both ways — columns lighting in
    /// turn, whatever the row.
    Wave { speed: f32, width: f32 },
    /// Everything within reach at once, dimmer with distance.
    Flash,
}

/// What a press does. Absent from an ambience that does not react.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Reaction {
    pub colour: ReactionColour,
    /// How long the struck key takes to fade.
    #[serde(with = "millis")]
    pub key: Duration,
    pub spread: Spread,
    /// How long the spread takes to fade.
    #[serde(with = "millis")]
    pub fade: Duration,
    /// How far the spread goes, in device widths. `None` is everywhere — and
    /// then the rest of the group reacts too.
    pub reach: Option<f32>,
}

impl Reaction {
    /// How long a press matters for. Older presses can be forgotten.
    pub fn lasts(&self) -> Duration {
        self.key.max(self.fade) + Duration::from_millis(50)
    }

    /// How strongly the pixel at `row`, `column` reacts, 0..1, to every press.
    pub fn at(&self, row: u8, column: u8, geometry: Geometry, presses: &[Press]) -> f32 {
        presses
            .iter()
            .map(|press| self.one(row, column, geometry, *press))
            .fold(0.0, f32::max)
    }

    fn one(&self, row: u8, column: u8, geometry: Geometry, press: Press) -> f32 {
        let key = fading(press.age, self.key);
        let spread = fading(press.age, self.fade);

        match press.struck {
            Struck::Whole => key.max(spread),
            // No keys here to spread across, so only an unlimited reach gets
            // to this device — and it arrives as a flash, whatever the shape.
            Struck::Elsewhere => {
                if self.reach.is_none() && !matches!(self.spread, Spread::None) {
                    spread
                } else {
                    0.0
                }
            }
            Struck::Key {
                row: struck_row,
                column: struck_column,
            } => {
                if (row, column) == (struck_row, struck_column) {
                    return key.max(spread);
                }
                // In key units over the width, so a ring is round on a keyboard
                // whose rows and columns are both about one key apart.
                let width = f32::from(geometry.columns.max(1));
                let across = (f32::from(column) - f32::from(struck_column)) / width;
                let down = (f32::from(row) - f32::from(struck_row)) / width;

                let distance = match self.spread {
                    Spread::Wave { .. } => across.abs(),
                    _ => (across * across + down * down).sqrt(),
                };
                if self.reach.is_some_and(|reach| distance > reach) {
                    return 0.0;
                }

                let seconds = press.age.as_secs_f32();
                let shape = match self.spread {
                    Spread::None => 0.0,
                    Spread::Ripple { speed, width } | Spread::Wave { speed, width } => {
                        let front = seconds * speed;
                        (1.0 - (distance - front).abs() / width.max(f32::EPSILON)).clamp(0.0, 1.0)
                    }
                    Spread::Flash => match self.reach {
                        Some(reach) => (1.0 - distance / reach.max(f32::EPSILON)).clamp(0.0, 1.0),
                        None => 1.0,
                    },
                };
                shape * spread
            }
        }
    }

    /// The reaction's colour at a place, given what the ambience has there.
    pub fn colour(&self, ambience_hue: Rgb) -> Rgb {
        match self.colour {
            ReactionColour::Ambience => ambience_hue,
            ReactionColour::Fixed { rgb } => rgb,
        }
    }
}

/// 1 when it has just happened, 0 once `over` has passed, straight between.
fn fading(age: Duration, over: Duration) -> f32 {
    let over = over.as_secs_f32().max(f32::EPSILON);
    (1.0 - age.as_secs_f32() / over).clamp(0.0, 1.0)
}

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

#[cfg(test)]
mod tests {
    use super::*;

    const KEYBOARD: Geometry = Geometry::new(6, 22);

    fn reaction(spread: Spread, reach: Option<f32>) -> Reaction {
        Reaction {
            colour: ReactionColour::Fixed {
                rgb: Rgb::new(255, 255, 255),
            },
            key: Duration::from_millis(1000),
            spread,
            fade: Duration::from_millis(1000),
            reach,
        }
    }

    fn struck(row: u8, column: u8, seconds: f32) -> Press {
        Press {
            struck: Struck::Key { row, column },
            age: Duration::from_secs_f32(seconds),
        }
    }

    #[test]
    fn the_struck_key_lights_and_fades() {
        let only = reaction(Spread::None, None);
        assert_eq!(only.at(3, 5, KEYBOARD, &[struck(3, 5, 0.0)]), 1.0);
        assert!((only.at(3, 5, KEYBOARD, &[struck(3, 5, 0.5)]) - 0.5).abs() < 1e-3);
        assert_eq!(only.at(3, 5, KEYBOARD, &[struck(3, 5, 1.5)]), 0.0);
        assert_eq!(only.at(3, 6, KEYBOARD, &[struck(3, 5, 0.0)]), 0.0, "alone");
    }

    #[test]
    fn a_ripple_opens_out_from_the_key() {
        // A width a second: after 5/22 s the ring is five keys out.
        let ripple = reaction(
            Spread::Ripple {
                speed: 1.0,
                width: 0.05,
            },
            None,
        );
        let press = [struck(3, 10, 5.0 / 22.0)];
        assert!(
            ripple.at(3, 15, KEYBOARD, &press) > 0.5,
            "on the ring, across"
        );
        assert!(ripple.at(3, 5, KEYBOARD, &press) > 0.5, "and the other way");
        assert_eq!(ripple.at(3, 12, KEYBOARD, &press), 0.0, "inside it, dark");
    }

    #[test]
    fn a_wave_runs_along_the_row_whatever_the_row() {
        let wave = reaction(
            Spread::Wave {
                speed: 1.0,
                width: 0.05,
            },
            None,
        );
        let press = [struck(3, 10, 5.0 / 22.0)];
        assert!(
            wave.at(0, 15, KEYBOARD, &press) > 0.5,
            "a column, top row too"
        );
        assert!(wave.at(5, 15, KEYBOARD, &press) > 0.5, "bottom row too");
    }

    #[test]
    fn a_radius_stops_the_spread_and_keeps_the_group_out() {
        let near = reaction(Spread::Flash, Some(3.0 / 22.0));
        let press = [struck(3, 10, 0.0)];
        assert!(near.at(3, 12, KEYBOARD, &press) > 0.0, "two keys away: in");
        assert_eq!(near.at(3, 15, KEYBOARD, &press), 0.0, "five away: out");

        let elsewhere = [Press {
            struck: Struck::Elsewhere,
            age: Duration::ZERO,
        }];
        assert_eq!(near.at(0, 0, KEYBOARD, &elsewhere), 0.0);
        assert_eq!(
            reaction(Spread::Flash, None).at(0, 0, KEYBOARD, &elsewhere),
            1.0,
            "no radius: the rest of the group flashes"
        );
    }

    #[test]
    fn a_click_lights_the_whole_device() {
        let only = reaction(Spread::None, None);
        let click = [Press {
            struck: Struck::Whole,
            age: Duration::ZERO,
        }];
        assert_eq!(only.at(0, 0, Geometry::new(1, 1), &click), 1.0);
    }

    #[test]
    fn crosses_the_boundary_in_milliseconds() {
        let json = r##"{"colour":{"kind":"fixed","rgb":"#ffffff"},"key":800,"spread":{"type":"ripple","speed":1.5,"width":0.1},"fade":1200,"reach":null}"##;
        let parsed: Reaction = serde_json::from_str(json).unwrap();
        assert_eq!(parsed.key, Duration::from_millis(800));
        assert_eq!(parsed.reach, None);
        assert_eq!(serde_json::to_string(&parsed).unwrap(), json);
    }
}
