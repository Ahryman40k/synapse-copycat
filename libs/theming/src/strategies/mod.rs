//! The strategies, one file each. Read any one of them alone: each says
//! which facts it needs and what it would do, and none refers to another.

mod dms;
mod gnome;
mod kde;
mod matugen;
mod unassisted;

pub use dms::{DmsDynamic, DmsFixed};
pub use gnome::GnomeAccent;
pub use kde::{KdeFixedAccent, KdeWallpaperAccent};
pub use matugen::Matugen;
pub use unassisted::Unassisted;

#[cfg(test)]
pub(crate) mod fixtures {
    use crate::{Context, Dms, Matugen};

    /// A context where nothing is known — each test adds the facts it needs.
    pub fn bare() -> Context {
        Context {
            os: None,
            session: wallpaper::Session {
                desktop: None,
                kind: None,
            },
            dms: None,
            kde_accent_from_wallpaper: None,
            gsettings: false,
            matugen: None,
        }
    }

    pub fn on(desktop: &str) -> Context {
        Context {
            session: wallpaper::Session {
                desktop: Some(desktop.into()),
                kind: Some("wayland".into()),
            },
            ..bare()
        }
    }

    pub fn with_dms(theme: &str) -> Context {
        Context {
            dms: Some(Dms {
                theme: Some(theme.into()),
                colours: Some("/home/you/.cache/DankMaterialShell/dms-colors.json".into()),
                primary: Some("#6fd2ff".into()),
            }),
            ..on("Hyprland")
        }
    }

    pub fn with_matugen(configured: bool) -> Context {
        Context {
            matugen: Some(Matugen { configured }),
            ..on("niri")
        }
    }
}
