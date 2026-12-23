//! Compositions: layers of effects, each over the LEDs it was given.
//!
//! An **effect** is an ambience — colour × motion × brightness, plus a
//! reaction — and nothing in `ambience` changes for it. A **layer** stacks
//! effects and says where they land: its `Selection`, kept per device shape,
//! so a layer made on one 6x22 keyboard lands on the same cells of any other.
//! A **composition** stacks layers, bottom to top.
//!
//! A group's plain ambience is a composition of one layer and one effect,
//! covering everything — `Composition::single` — which is how a group saved
//! before there were compositions is drawn, unchanged.
//!
//! ⚠️ **Written twice**, like the ambience: `libs/backend-api`'s
//! `composition.ts` draws the studio's preview with the same rules, and the
//! same cases are tested on both sides.

use std::collections::BTreeMap;
use std::time::Duration;

use serde::{Deserialize, Serialize};

use super::ambience::{Ambience, Tick};
use super::frame::{Frame, Geometry, Rgb};
use super::reaction::Press;

/// How a layer — or an effect inside one — lands on what is beneath it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Blend {
    /// Replaces what is beneath, within the selection — black included.
    #[default]
    Over,
    /// The brighter of the two, channel by channel: light laid over light,
    /// what the reaction already does.
    Lighter,
    /// The sum, clipped. Brightens; two halves make a whole.
    Add,
    /// The product. Darkens: a mask, a vignette.
    Multiply,
}

impl Blend {
    pub fn apply(self, beneath: Rgb, above: Rgb) -> Rgb {
        let each = |f: fn(u8, u8) -> u8| {
            Rgb::new(
                f(beneath.r, above.r),
                f(beneath.g, above.g),
                f(beneath.b, above.b),
            )
        };
        match self {
            Self::Over => above,
            Self::Lighter => beneath.lighter(above),
            Self::Add => each(|a, b| a.saturating_add(b)),
            Self::Multiply => each(|a, b| ((u16::from(a) * u16::from(b) + 127) / 255) as u8),
        }
    }
}

/// What a layer covers on one shape of device.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Cover {
    All,
    None,
    /// These cells, as `[row, column]`. A cell outside the device is ignored —
    /// a selection made on a bigger board loses its edge, it does not fail.
    Cells {
        cells: Vec<[u8; 2]>,
    },
}

/// Which LEDs a layer lands on, per device shape.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Selection {
    /// Keyed by `Selection::shape` — `"6x22"`, `"1x14"`.
    #[serde(default)]
    pub shapes: BTreeMap<String, Cover>,
    /// For a shape not listed: the whole device, or nothing of it.
    pub otherwise: bool,
}

impl Selection {
    /// Every LED of every device.
    pub fn everything() -> Self {
        Self {
            shapes: BTreeMap::new(),
            otherwise: true,
        }
    }

    /// The key a shape is stored under.
    pub fn shape(geometry: Geometry) -> String {
        format!("{}x{}", geometry.rows, geometry.columns)
    }

    /// What it covers on a device of this shape, cell by cell, row by row.
    /// `None` when it covers nothing, so a layer can be skipped whole.
    pub fn mask(&self, geometry: Geometry) -> Option<Vec<bool>> {
        let count = geometry.led_count();
        let cover = self.shapes.get(&Self::shape(geometry));
        let mask = match cover {
            Some(Cover::All) => vec![true; count],
            Some(Cover::None) => return None,
            Some(Cover::Cells { cells }) => {
                let mut mask = vec![false; count];
                for [row, column] in cells {
                    if *row < geometry.rows && *column < geometry.columns {
                        mask[usize::from(*row) * usize::from(geometry.columns)
                            + usize::from(*column)] = true;
                    }
                }
                mask
            }
            None if self.otherwise => vec![true; count],
            None => return None,
        };
        mask.contains(&true).then_some(mask)
    }
}

/// An ambience inside a layer, and how it lands on the effects beneath it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Effect {
    pub ambience: Ambience,
    #[serde(default)]
    pub blend: Blend,
    /// One cycle every this many beats of the composition's tempo. Read by
    /// the studio, which writes the speeds from it; the engine draws the
    /// speeds and never needs it.
    #[serde(default)]
    pub beats: Option<f32>,
}

/// A calque: effects stacked over a selection.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Layer {
    pub name: String,
    pub visible: bool,
    #[serde(default)]
    pub blend: Blend,
    /// 0..1, how much of the layer shows over what is beneath.
    pub opacity: f32,
    pub selection: Selection,
    pub effects: Vec<Effect>,
}

/// Layers, bottom to top, under a name.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Composition {
    pub name: String,
    pub layers: Vec<Layer>,
    /// Beats per minute, when the effects keep time together.
    #[serde(default)]
    pub tempo: Option<f32>,
}

impl Composition {
    /// A plain ambience as a composition: one layer, one effect, everywhere.
    pub fn single(ambience: Ambience) -> Self {
        Self {
            name: String::new(),
            layers: vec![Layer {
                name: "Ambience".into(),
                visible: true,
                blend: Blend::Over,
                opacity: 1.0,
                selection: Selection::everything(),
                effects: vec![Effect {
                    ambience,
                    blend: Blend::Over,
                    beats: None,
                }],
            }],
            tempo: None,
        }
    }

    /// The ambience that speaks for it where only one can be shown — a card's
    /// summary, the interface's colour: the first effect of the lowest
    /// visible layer, which is usually the base everything else sits on.
    pub fn lead(&self) -> Option<&Ambience> {
        self.layers
            .iter()
            .filter(|layer| layer.visible)
            .flat_map(|layer| layer.effects.iter())
            .map(|effect| &effect.ambience)
            .next()
    }

    /// How long a press matters for, when anything in it reacts.
    pub fn reacts_for(&self) -> Option<Duration> {
        self.effects()
            .filter_map(|effect| effect.ambience.reaction.as_ref())
            .map(|reaction| reaction.lasts())
            .max()
    }

    fn effects(&self) -> impl Iterator<Item = &Effect> {
        self.layers
            .iter()
            .filter(|layer| layer.visible)
            .flat_map(|layer| layer.effects.iter())
    }

    pub fn compose(&self, geometry: Geometry, tick: Tick) -> Frame {
        self.compose_with(geometry, tick, &[])
    }

    /// The frame: layers bottom to top, each blended over what is beneath
    /// within its selection, at its opacity.
    pub fn compose_with(&self, geometry: Geometry, tick: Tick, presses: &[Press]) -> Frame {
        let mut frame = Frame::black(geometry);
        for layer in self.layers.iter().filter(|layer| layer.visible) {
            if layer.effects.is_empty() || layer.opacity <= 0.0 {
                continue;
            }
            let Some(mask) = layer.selection.mask(geometry) else {
                continue;
            };

            // The layer's own picture: its effects stacked onto black.
            let mut drawn = Frame::black(geometry);
            for effect in &layer.effects {
                let above = effect.ambience.compose_with(geometry, tick, presses);
                for_each_cell(geometry, |row, column| {
                    let pixel = effect
                        .blend
                        .apply(drawn.get(row, column), above.get(row, column));
                    drawn.set(row, column, pixel);
                });
            }

            let opacity = layer.opacity.clamp(0.0, 1.0);
            for_each_cell(geometry, |row, column| {
                let index = usize::from(row) * usize::from(geometry.columns) + usize::from(column);
                if !mask[index] {
                    return;
                }
                let beneath = frame.get(row, column);
                let blended = layer.blend.apply(beneath, drawn.get(row, column));
                frame.set(row, column, mix(beneath, blended, opacity));
            });
        }
        frame
    }
}

fn for_each_cell(geometry: Geometry, mut each: impl FnMut(u8, u8)) {
    for row in 0..geometry.rows {
        for column in 0..geometry.columns {
            each(row, column);
        }
    }
}

/// `from` towards `to`, by `amount` 0..1.
fn mix(from: Rgb, to: Rgb, amount: f32) -> Rgb {
    let channel = |a: u8, b: u8| {
        (f32::from(a) + (f32::from(b) - f32::from(a)) * amount)
            .round()
            .clamp(0.0, 255.0) as u8
    };
    Rgb::new(
        channel(from.r, to.r),
        channel(from.g, to.g),
        channel(from.b, to.b),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    const KEYBOARD: Geometry = Geometry::new(6, 22);
    const STRIP: Geometry = Geometry::new(1, 14);

    const RED: Rgb = Rgb::new(255, 0, 0);
    const BLUE: Rgb = Rgb::new(0, 0, 255);
    const GREY: Rgb = Rgb::new(128, 128, 128);

    fn layer(colour: Rgb, selection: Selection) -> Layer {
        Layer {
            name: "layer".into(),
            visible: true,
            blend: Blend::Over,
            opacity: 1.0,
            selection,
            effects: vec![Effect {
                ambience: Ambience::still(colour),
                blend: Blend::Over,
                beats: None,
            }],
        }
    }

    fn of(layers: Vec<Layer>) -> Composition {
        Composition {
            name: "test".into(),
            layers,
            tempo: None,
        }
    }

    fn cells(cells: &[[u8; 2]]) -> Selection {
        Selection {
            shapes: BTreeMap::from([(
                "6x22".to_string(),
                Cover::Cells {
                    cells: cells.to_vec(),
                },
            )]),
            otherwise: false,
        }
    }

    #[test]
    fn a_single_ambience_draws_exactly_as_the_ambience_does() {
        // A group saved before compositions must not change by a pixel.
        let ambience = Ambience::still(Rgb::new(10, 200, 30));
        let tick = Tick::at(1.5);
        assert_eq!(
            Composition::single(ambience.clone()).compose(KEYBOARD, tick),
            ambience.compose(KEYBOARD, tick)
        );
    }

    #[test]
    fn a_layer_lands_on_its_cells_only() {
        let composition = of(vec![
            layer(BLUE, Selection::everything()),
            layer(RED, cells(&[[2, 3], [3, 3]])),
        ]);
        let frame = composition.compose(KEYBOARD, Tick::at(0.0));
        assert_eq!(frame.get(2, 3), RED);
        assert_eq!(frame.get(3, 3), RED);
        assert_eq!(frame.get(2, 4), BLUE);
        assert_eq!(frame.get(0, 0), BLUE);
    }

    #[test]
    fn a_shape_the_selection_does_not_name_follows_otherwise() {
        let mut keys_only = cells(&[[0, 0]]);
        assert_eq!(keys_only.mask(STRIP), None);
        keys_only.otherwise = true;
        assert_eq!(keys_only.mask(STRIP), Some(vec![true; 14]));
    }

    #[test]
    fn a_cell_outside_the_device_is_ignored() {
        let selection = cells(&[[0, 0], [9, 40]]);
        let mask = selection.mask(KEYBOARD).unwrap();
        assert_eq!(mask.iter().filter(|cell| **cell).count(), 1);
    }

    #[test]
    fn a_hidden_layer_and_an_empty_selection_draw_nothing() {
        let mut hidden = layer(RED, Selection::everything());
        hidden.visible = false;
        let nowhere = layer(RED, cells(&[]));
        let frame = of(vec![layer(BLUE, Selection::everything()), hidden, nowhere])
            .compose(KEYBOARD, Tick::at(0.0));
        assert_eq!(frame.get(0, 0), BLUE);
    }

    #[test]
    fn opacity_mixes_with_what_is_beneath() {
        let mut half = layer(Rgb::new(255, 255, 255), Selection::everything());
        half.opacity = 0.5;
        let frame = of(vec![layer(Rgb::BLACK, Selection::everything()), half])
            .compose(KEYBOARD, Tick::at(0.0));
        assert_eq!(frame.get(0, 0), GREY);
    }

    #[test]
    fn the_four_blends() {
        let below = Rgb::new(200, 100, 0);
        let above = Rgb::new(100, 200, 255);
        assert_eq!(Blend::Over.apply(below, above), above);
        assert_eq!(Blend::Lighter.apply(below, above), Rgb::new(200, 200, 255));
        assert_eq!(Blend::Add.apply(below, above), Rgb::new(255, 255, 255));
        assert_eq!(Blend::Multiply.apply(below, above), Rgb::new(78, 78, 0));
    }

    #[test]
    fn effects_inside_a_layer_stack_with_their_own_blend() {
        let mut both = layer(RED, Selection::everything());
        both.effects.push(Effect {
            ambience: Ambience::still(BLUE),
            blend: Blend::Add,
            beats: None,
        });
        let frame = of(vec![both]).compose(STRIP, Tick::at(0.0));
        assert_eq!(frame.get(0, 5), Rgb::new(255, 0, 255));
    }

    #[test]
    fn the_lead_is_the_first_visible_effect() {
        let mut hidden = layer(RED, Selection::everything());
        hidden.visible = false;
        let composition = of(vec![hidden, layer(BLUE, Selection::everything())]);
        assert_eq!(composition.lead(), Some(&Ambience::still(BLUE)));
    }

    #[test]
    fn it_reads_and_writes_the_shape_the_interface_sends() {
        let json = r##"{
            "name": "Night desk",
            "tempo": 96,
            "layers": [{
                "name": "WASD",
                "visible": true,
                "blend": "lighter",
                "opacity": 0.8,
                "selection": {
                    "shapes": { "6x22": { "kind": "cells", "cells": [[2, 3]] }, "1x14": { "kind": "all" } },
                    "otherwise": false
                },
                "effects": [{
                    "ambience": {
                        "colour": { "type": "palette", "colours": ["#ff0000"], "turnsPerSecond": 0, "repeats": 0 },
                        "motion": { "type": "none" },
                        "brightness": { "type": "fixed", "level": 1 }
                    },
                    "blend": "add",
                    "beats": 2
                }]
            }]
        }"##;
        let composition: Composition = serde_json::from_str(json).unwrap();
        assert_eq!(composition.tempo, Some(96.0));
        assert_eq!(composition.layers[0].blend, Blend::Lighter);
        assert_eq!(composition.layers[0].effects[0].beats, Some(2.0));
        let again: Composition =
            serde_json::from_str(&serde_json::to_string(&composition).unwrap()).unwrap();
        assert_eq!(again, composition);
    }
}
