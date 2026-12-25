//! DankMaterialShell — a shell drawn over niri, Hyprland, sway…, which owns
//! the wallpaper *and*, through matugen, the colours of the compositor, the
//! terminals, GTK, Qt and Neovim (its `colors.kdl`, `colors.lua`… includes).
//!
//! Whether those colours follow the wallpaper is one setting of its own:
//! `currentThemeName == "dynamic"`. Seen on the bench: Synapse set the
//! wallpaper through DMS at 15:45:56, DMS rewrote niri's and Hyprland's
//! colours at 15:45:59.

use crate::{Context, Kind, Role, Strategy, Verdict};

const DYNAMIC: &str = "dynamic";

/// DMS runs with its dynamic theme: it already does the whole job.
pub struct DmsDynamic;

impl Strategy for DmsDynamic {
    fn kind(&self) -> Kind {
        Kind::DmsDynamic
    }
    fn label(&self) -> &'static str {
        "DankMaterialShell, dynamic theme"
    }
    fn examine(&self, context: &Context) -> Verdict {
        match &context.dms {
            None => Verdict::Passes { reason: "DankMaterialShell does not run".into() },
            Some(dms) if dms.theme.as_deref() == Some(DYNAMIC) => Verdict::Claims {
                reason: "DankMaterialShell runs with its dynamic theme: it regenerates every colour from the wallpaper it draws".into(),
            },
            Some(dms) => Verdict::Passes {
                reason: format!("DankMaterialShell runs, with a fixed theme ({})", theme_name(dms.theme.as_deref())),
            },
        }
    }
    fn role(&self, _: &Context) -> Role {
        Role::Delegate {
            owner: "DankMaterialShell".into(),
        }
    }
}

/// DMS runs with a fixed theme: it owns the colour files, so nobody else may
/// write them — and they will not follow until its theme is dynamic.
pub struct DmsFixed;

impl Strategy for DmsFixed {
    fn kind(&self) -> Kind {
        Kind::DmsFixed
    }
    fn label(&self) -> &'static str {
        "DankMaterialShell, fixed theme"
    }
    fn examine(&self, context: &Context) -> Verdict {
        match &context.dms {
            Some(dms) if dms.theme.as_deref() != Some(DYNAMIC) => Verdict::Claims {
                reason: format!(
                    "DankMaterialShell owns the desktop's colours, with a fixed theme ({})",
                    theme_name(dms.theme.as_deref())
                ),
            },
            Some(_) => Verdict::Passes {
                reason: "its theme is dynamic".into(),
            },
            None => Verdict::Passes {
                reason: "DankMaterialShell does not run".into(),
            },
        }
    }
    fn role(&self, _: &Context) -> Role {
        Role::Advise {
            advice: "Choose the dynamic theme in DankMaterialShell's settings (Theme & Colours) — it then follows every wallpaper Synapse sets".into(),
        }
    }
}

fn theme_name(theme: Option<&str>) -> &str {
    theme.unwrap_or("unreadable settings")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::strategies::fixtures::*;

    #[test]
    fn dynamic_claims_only_a_dynamic_dms() {
        assert!(DmsDynamic.examine(&with_dms("dynamic")).claims());
        assert!(!DmsDynamic.examine(&with_dms("joziCityNights")).claims());
        assert!(!DmsDynamic.examine(&on("Hyprland")).claims());
    }

    #[test]
    fn fixed_claims_any_other_theme_and_unreadable_settings() {
        assert!(DmsFixed.examine(&with_dms("custom")).claims());
        let unreadable = Context {
            dms: Some(crate::Dms { theme: None }),
            ..on("niri")
        };
        assert!(DmsFixed.examine(&unreadable).claims());
        assert!(!DmsFixed.examine(&with_dms("dynamic")).claims());
    }
}
