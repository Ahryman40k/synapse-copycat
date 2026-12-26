//! Stage 3 — the detection algorithm, in one array.
//!
//! Every strategy examines the context; the **first** that claims, in the
//! order below, is chosen. All verdicts are kept, so the interface can show
//! the whole reasoning — including what would have been chosen next.

use crate::strategies::*;
use crate::{Accent, Context, Evidence, Kind, Role, Strategy, Verdict};
use serde::Serialize;

/// The order is the policy. Why each sits where it does:
///
/// 1. **Owners before tools.** A shell or a desktop that already writes the
///    colours decides alone — anything else would be a second writer on its
///    files (`wallpaper::available_on` learnt it on GNOME).
///    - `DmsDynamic`, `DmsFixed` — DMS draws over any compositor, so it is
///      asked before the desktop: under Hyprland or niri the desktop name
///      says nothing about who owns the colours.
///    - `KdeWallpaperAccent`, `KdeFixedAccent` — Plasma owns its scheme.
///    - `GnomeAccent` — GNOME owns its colours; the accent is all it lets in.
/// 2. **A tool, when nobody owns them.** `Matugen` — with templates only.
/// 3. **Nobody.** `Unassisted` always claims: a decision is never empty.
///
/// Inside one owner, the strategy that delegates comes before the one that
/// advises: the narrower claim first.
pub const ORDER: &[&dyn Strategy] = &[
    &DmsDynamic,
    &DmsFixed,
    &KdeWallpaperAccent,
    &KdeFixedAccent,
    &GnomeAccent,
    &Matugen,
    &Unassisted,
];

/// One strategy's verdict, in the order it was asked.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Examined {
    pub strategy: Kind,
    pub label: &'static str,
    #[serde(flatten)]
    pub verdict: Verdict,
}

/// What was found, who was chosen, what Moodlight does about it, and why.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Decision {
    pub context: Context,
    pub chosen: Kind,
    pub role: Role,
    /// What would prove the chosen owner followed — `None` when there is
    /// nothing to watch.
    pub evidence: Option<Evidence>,
    /// The colour the desktop shows because of the chosen owner — `None`
    /// when it cannot be read or does not follow the wallpaper.
    pub accent: Option<Accent>,
    /// Every strategy, in [`ORDER`], with its verdict.
    pub examined: Vec<Examined>,
}

/// Run the algorithm over a context.
pub fn decide(context: &Context) -> Decision {
    decide_among(context, ORDER)
}

fn decide_among(context: &Context, order: &[&dyn Strategy]) -> Decision {
    let examined: Vec<Examined> = order
        .iter()
        .map(|strategy| Examined {
            strategy: strategy.kind(),
            label: strategy.label(),
            verdict: strategy.examine(context),
        })
        .collect();

    // `Unassisted` closes the list and always claims; the expect states it.
    let winner = order
        .iter()
        .zip(&examined)
        .find(|(_, examined)| examined.verdict.claims())
        .map(|(strategy, _)| *strategy)
        .expect("the last strategy always claims");

    Decision {
        context: context.clone(),
        chosen: winner.kind(),
        role: winner.role(context),
        evidence: winner.evidence(context),
        accent: winner.accent(context),
        examined,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::strategies::fixtures::*;
    use crate::Matugen as MatugenFacts;

    #[test]
    fn the_bench_delegates_to_dms_even_with_matugen_configured() {
        let context = Context {
            matugen: Some(MatugenFacts { configured: true }),
            ..with_dms("dynamic")
        };
        let decision = decide(&context);
        assert_eq!(decision.chosen, Kind::DmsDynamic);
        assert_eq!(
            decision.role,
            Role::Delegate {
                owner: "DankMaterialShell".into()
            }
        );
        // matugen would have claimed too: the trace says so.
        let matugen = decision
            .examined
            .iter()
            .find(|e| e.strategy == Kind::Matugen)
            .unwrap();
        assert!(matugen.verdict.claims());
    }

    #[test]
    fn a_fixed_dms_is_advised_rather_than_overwritten_by_matugen() {
        let context = Context {
            matugen: Some(MatugenFacts { configured: true }),
            ..with_dms("custom")
        };
        assert_eq!(decide(&context).chosen, Kind::DmsFixed);
    }

    #[test]
    fn a_bare_compositor_with_matugen_drives_it() {
        assert_eq!(decide(&with_matugen(true)).chosen, Kind::Matugen);
    }

    #[test]
    fn the_desktops_each_find_their_own() {
        assert_eq!(decide(&on("KDE")).chosen, Kind::KdeFixedAccent);
        let gnome = Context {
            gsettings: true,
            ..on("GNOME")
        };
        assert_eq!(decide(&gnome).chosen, Kind::GnomeAccent);
    }

    #[test]
    fn only_a_dynamic_dms_lends_its_colour() {
        // A fixed theme leaves the file as the dynamic one last wrote it.
        assert_eq!(decide(&with_dms("custom")).accent, None);
        assert_eq!(decide(&with_matugen(true)).accent, None);
        assert_eq!(
            decide(&with_dms("dynamic")).accent.map(|a| a.colour),
            Some("#6fd2ff".into())
        );
    }

    #[test]
    fn nothing_known_is_still_a_decision() {
        let decision = decide(&bare());
        assert_eq!(decision.chosen, Kind::Unassisted);
        assert!(matches!(decision.role, Role::Advise { .. }));
        assert_eq!(decision.examined.len(), ORDER.len());
    }

    #[test]
    fn every_strategy_is_in_the_order_once_and_unassisted_closes_it() {
        let kinds: Vec<Kind> = ORDER.iter().map(|s| s.kind()).collect();
        for (i, kind) in kinds.iter().enumerate() {
            assert!(!kinds[i + 1..].contains(kind), "{kind:?} twice");
        }
        assert_eq!(kinds.last(), Some(&Kind::Unassisted));
    }

    #[test]
    fn the_wire_shape_the_interface_validates() {
        let decision = decide(&with_dms("dynamic"));
        let json = serde_json::to_value(&decision).unwrap();
        assert_eq!(json["chosen"], "dmsDynamic");
        assert_eq!(
            json["role"],
            serde_json::json!({ "mode": "delegate", "owner": "DankMaterialShell" })
        );
        assert_eq!(json["examined"][0]["strategy"], "dmsDynamic");
        assert_eq!(json["examined"][0]["verdict"], "claims");
        assert!(json["examined"][0]["reason"].is_string());
        assert_eq!(json["context"]["dms"]["theme"], "dynamic");
        assert!(json["context"]["dms"]["colours"].is_string());
        assert_eq!(json["evidence"]["through"], "DankMaterialShell");
        assert!(json["evidence"]["files"].is_array());
        assert_eq!(
            json["accent"],
            serde_json::json!({ "owner": "DankMaterialShell", "colour": "#6fd2ff" })
        );
        assert_eq!(json["context"]["session"]["desktop"], "Hyprland");
        assert!(json["context"]["kdeAccentFromWallpaper"].is_null());
    }
}
