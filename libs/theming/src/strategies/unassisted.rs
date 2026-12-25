//! Nobody — the last of the list, and it always claims, so a decision is
//! never empty. It says what is missing rather than nothing.

use crate::{Context, Kind, Role, Strategy, Verdict};

pub struct Unassisted;

impl Strategy for Unassisted {
    fn kind(&self) -> Kind {
        Kind::Unassisted
    }
    fn label(&self) -> &'static str {
        "Nothing follows"
    }
    fn examine(&self, _: &Context) -> Verdict {
        Verdict::Claims {
            reason: "the fallback — it claims whatever the machine runs, and wins only when nothing above did".into(),
        }
    }
    fn role(&self, context: &Context) -> Role {
        let advice = match &context.matugen {
            Some(_) => "Give matugen templates (~/.config/matugen/config.toml) for the tools whose colours should follow",
            None => "Install matugen and give it templates for the tools whose colours should follow",
        };
        Role::Advise {
            advice: advice.into(),
        }
    }
}
