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
//! **Then the proof** (`observe.rs`): a strategy that delegates also gives its
//! [`Evidence`] — the files its owner rewrites. After each wallpaper Moodlight
//! sets, [`watch`] checks they changed, and says so: followed, not followed,
//! or bypassed (set by a tool the owner does not see). A belief built from
//! settings is confirmed, or contradicted, by what happened (THM-7).
//!
//! **And the colour** (THM-10): a strategy whose owner's colours can be read
//! gives its [`Accent`] — the colour the desktop shows — so Moodlight's own
//! interface can match it instead of computing a second one.
//!
//! ⚠️ **Driving a tool is not done yet.** A `drive` role says what Moodlight
//! *would* run (THM-5, THM-6).

mod context;
mod decide;
mod observe;
mod strategies;
mod strategy;

pub use context::{Context, Dms, Matugen, Os, Probe, System};
pub use decide::{decide, Decision, Examined, ORDER};
pub use observe::{bypassed, changed, watch, Evidence, Observation, WAIT};
pub use strategy::{Accent, Kind, Role, Strategy, Verdict};

/// Gather the context from this machine and decide.
pub fn detect() -> Decision {
    decide(&Context::gather(&System))
}
