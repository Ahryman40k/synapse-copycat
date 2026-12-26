//! matugen — turns an image into a Material 3 scheme and fills the user's
//! templates (`matugen/config.toml`): Hyprland, niri, kitty, Neovim, GTK…
//! Driving it means Moodlight writes no colour file of its own.
//!
//! Only when nobody owns the colours: DMS runs matugen itself, and two
//! writers on its files is exactly what the order in `decide.rs` prevents.

use crate::{Context, Kind, Role, Strategy, Verdict};

pub struct Matugen;

impl Strategy for Matugen {
    fn kind(&self) -> Kind {
        Kind::Matugen
    }
    fn label(&self) -> &'static str {
        "matugen and your templates"
    }
    fn examine(&self, context: &Context) -> Verdict {
        match &context.matugen {
            None => Verdict::Passes {
                reason: "matugen is not installed".into(),
            },
            Some(matugen) if !matugen.configured => Verdict::Passes {
                reason:
                    "matugen is installed without a config.toml — it would have no template to fill"
                        .into(),
            },
            Some(_) => Verdict::Claims {
                reason: "matugen is installed with templates, and nobody else owns the colours"
                    .into(),
            },
        }
    }
    fn role(&self, _: &Context) -> Role {
        Role::Drive {
            tool: "matugen image <wallpaper>".into(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::strategies::fixtures::*;

    #[test]
    fn matugen_needs_templates() {
        assert!(Matugen.examine(&with_matugen(true)).claims());
        assert!(!Matugen.examine(&with_matugen(false)).claims());
        assert!(!Matugen.examine(&on("niri")).claims());
    }
}
