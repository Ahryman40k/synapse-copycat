//! Stage 2 — the shape every strategy has.

use crate::{Context, Evidence};
use serde::Serialize;

/// Which strategy — a stable name the interface can key on.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    DmsDynamic,
    DmsFixed,
    KdeWallpaperAccent,
    KdeFixedAccent,
    GnomeAccent,
    Matugen,
    Unassisted,
}

/// What Moodlight does when this strategy is the one — the operating mode.
///
/// Three, and only three. Every strategy maps to one of them, so the rest of
/// the application branches on a role, never on a desktop name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "mode", rename_all = "camelCase")]
pub enum Role {
    /// Someone else turns the wallpaper into colours. Moodlight sets the
    /// wallpaper through them and does nothing more — doing more would mean
    /// two writers on the same files.
    Delegate { owner: String },
    /// Nobody does it; Moodlight runs this tool after each wallpaper.
    Drive { tool: String },
    /// Nothing can follow as things stand; the reader is told what to change.
    Advise { advice: String },
}

/// The colour the desktop shows, and who chose it — what Moodlight's own
/// interface can take so it matches (THM-10). Only the hue and chroma are
/// used there; the lightness stays the interface's own (APP-1).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Accent {
    pub owner: String,
    /// `#rrggbb`.
    pub colour: String,
}

/// A strategy's answer to the context.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "verdict", rename_all = "camelCase")]
pub enum Verdict {
    /// "This is mine", and why.
    Claims { reason: String },
    /// "Not mine", and why not — shown too, so a reader whose desktop was
    /// not recognised can see which fact was missing.
    Passes { reason: String },
}

impl Verdict {
    pub fn claims(&self) -> bool {
        matches!(self, Verdict::Claims { .. })
    }
}

/// One way the desktop's colours can follow the wallpaper.
///
/// A strategy reads the context and nothing else — no file, no process, no
/// other strategy. That is what keeps the order in `decide.rs` the only place
/// where they meet.
pub trait Strategy: Sync {
    fn kind(&self) -> Kind;
    /// A few words for the interface: "DankMaterialShell, dynamic theme".
    fn label(&self) -> &'static str;
    fn examine(&self, context: &Context) -> Verdict;
    /// What Moodlight does if this strategy wins. Only asked of the winner.
    fn role(&self, context: &Context) -> Role;
    /// What would show the owner followed a wallpaper — the files it
    /// rewrites. `None` when there is nothing to watch: a strategy that
    /// advises, or an owner whose work cannot be seen from outside yet.
    fn evidence(&self, _context: &Context) -> Option<Evidence> {
        None
    }
    /// The colour the desktop shows because of this owner. `None` when it
    /// cannot be read, or would not be the desktop's: a scheme that does not
    /// follow the wallpaper leaves stale colours behind it.
    fn accent(&self, _context: &Context) -> Option<Accent> {
        None
    }
}
