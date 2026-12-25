//! KDE Plasma 6 — Plasma itself can take its accent colour from the
//! wallpaper ("Accent colour from wallpaper", `kdeglobals`). When it does,
//! Plasma is the owner; when it does not, it still owns the colour scheme.

use crate::{Context, Kind, Role, Strategy, Verdict};

const DESKTOP: &str = "KDE";

pub struct KdeWallpaperAccent;

impl Strategy for KdeWallpaperAccent {
    fn kind(&self) -> Kind {
        Kind::KdeWallpaperAccent
    }
    fn label(&self) -> &'static str {
        "Plasma, accent from wallpaper"
    }
    fn examine(&self, context: &Context) -> Verdict {
        if !context.desktop_is(DESKTOP) {
            return Verdict::Passes {
                reason: "the desktop is not KDE Plasma".into(),
            };
        }
        match context.kde_accent_from_wallpaper {
            Some(true) => Verdict::Claims {
                reason: "Plasma takes its accent colour from the wallpaper".into(),
            },
            _ => Verdict::Passes {
                reason: "Plasma's accent colour is not taken from the wallpaper".into(),
            },
        }
    }
    fn role(&self, _: &Context) -> Role {
        Role::Delegate {
            owner: "KDE Plasma".into(),
        }
    }
}

pub struct KdeFixedAccent;

impl Strategy for KdeFixedAccent {
    fn kind(&self) -> Kind {
        Kind::KdeFixedAccent
    }
    fn label(&self) -> &'static str {
        "Plasma, fixed accent"
    }
    fn examine(&self, context: &Context) -> Verdict {
        if context.desktop_is(DESKTOP) {
            Verdict::Claims {
                reason: "Plasma owns the colour scheme, with a fixed accent".into(),
            }
        } else {
            Verdict::Passes {
                reason: "the desktop is not KDE Plasma".into(),
            }
        }
    }
    fn role(&self, _: &Context) -> Role {
        Role::Advise {
            advice:
                "Turn on \"Accent colour from wallpaper\" in System Settings › Colours & Themes"
                    .into(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::strategies::fixtures::*;

    #[test]
    fn plasma_with_the_wallpaper_accent_is_delegated_to() {
        let context = Context {
            kde_accent_from_wallpaper: Some(true),
            ..on("KDE")
        };
        assert!(KdeWallpaperAccent.examine(&context).claims());
        assert!(!KdeWallpaperAccent.examine(&on("KDE")).claims());
    }

    #[test]
    fn any_plasma_is_claimed_by_the_fixed_accent() {
        assert!(KdeFixedAccent.examine(&on("KDE")).claims());
        assert!(!KdeFixedAccent.examine(&on("GNOME")).claims());
    }
}
