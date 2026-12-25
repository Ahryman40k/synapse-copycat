//! Who makes the desktop's colours follow the wallpaper — decided from what
//! the machine actually runs.
//!
//! **Three stages, each in its own module, and no `if` outside them.**
//!
//! ```text
//!  the machine ──▶ context.rs ──▶ strategies/ ──▶ decide.rs ──▶ Decision
//!   (env, files,    Context:       each strategy   the ordered     chosen strategy,
//!    processes,     plain facts,   examines the    list; the first its role, and the
//!    PATH)          gathered once  facts, claims   claim wins      whole trace
//!                                  or passes
//! ```
//!
//! 1. [`Context`] — **what is true**: the distribution, the session, which
//!    shell runs and in which theme mode, which tools are installed. The only
//!    stage that touches the machine, through a [`Probe`] a test replaces.
//! 2. [`Strategy`] — **one way the colours can follow**, one file each under
//!    `strategies/`. A strategy is a pure reading of the context: it claims
//!    the job (and says why) or passes (and says why not). It never looks at
//!    another strategy.
//! 3. [`decide`] — **the algorithm**: the strategies in a fixed order, owners
//!    before tools, the first claim wins, the last one always claims. The
//!    order *is* the policy; it is written in one array, with the reason for
//!    each position beside it.
//!
//! What comes out is a [`Decision`] — the winner, its [`Role`], and the
//! verdict of every strategy, so the interface can show *why* and not only
//! *what*.
//!
//! **The rule the order encodes**, learnt on the wallpaper (see
//! `wallpaper::available_on`): whoever already owns the desktop's colours
//! decides alone. Running matugen behind the back of a DankMaterialShell in
//! dynamic mode would have two writers on the same files.
//!
//! ⚠️ **This decides; it does not act yet.** A strategy's role says what
//! Synapse *would* do — delegate, drive a tool, or advise. Acting on it after
//! each wallpaper is the next step (requirements THM-3…).

mod context;
mod decide;
mod strategies;
mod strategy;

pub use context::{Context, Dms, Matugen, Os, Probe, System};
pub use decide::{decide, Decision, Examined, ORDER};
pub use strategy::{Kind, Role, Strategy, Verdict};

/// Gather the context from this machine and decide.
pub fn detect() -> Decision {
    decide(&Context::gather(&System))
}
