//! GNOME — no theme follows the wallpaper, but GNOME 47 and later have an
//! accent colour (`org.gnome.desktop.interface accent-color`), one of nine
//! named hues. Moodlight can pick the nearest to the wallpaper's.
//!
//! ⚠️ Untested on a real GNOME, like the GNOME wallpaper setter. Before 47
//! the key does not exist and writing it fails.

use crate::{Context, Kind, Role, Strategy, Verdict};

pub struct GnomeAccent;

impl Strategy for GnomeAccent {
    fn kind(&self) -> Kind {
        Kind::GnomeAccent
    }
    fn label(&self) -> &'static str {
        "GNOME accent colour"
    }
    fn examine(&self, context: &Context) -> Verdict {
        match (context.desktop_is("GNOME"), context.gsettings) {
            (false, _) => Verdict::Passes {
                reason: "the desktop is not GNOME".into(),
            },
            (true, false) => Verdict::Passes {
                reason: "gsettings is not installed".into(),
            },
            (true, true) => Verdict::Claims {
                reason: "GNOME owns the colours and offers an accent colour, one of nine".into(),
            },
        }
    }
    fn role(&self, _: &Context) -> Role {
        Role::Drive {
            tool: "gsettings (accent-color)".into(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::strategies::fixtures::*;

    #[test]
    fn gnome_needs_gsettings() {
        assert!(!GnomeAccent.examine(&on("GNOME")).claims());
        assert!(GnomeAccent
            .examine(&Context {
                gsettings: true,
                ..on("GNOME")
            })
            .claims());
        assert!(!GnomeAccent
            .examine(&Context {
                gsettings: true,
                ..on("niri")
            })
            .claims());
    }
}
