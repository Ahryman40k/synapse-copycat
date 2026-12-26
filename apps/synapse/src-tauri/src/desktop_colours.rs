//! After every wallpaper Moodlight sets, check that whoever owns the desktop's
//! colours followed it (requirements THM-7).
//!
//! The decision and the check are `libs/theming`; this is the application's
//! half — when to look, where to keep what was seen, and telling the window.
//! Three places set a wallpaper (the rotation, the transport, the button) and
//! all three call [`after_wallpaper`] the same way.

use serde::Serialize;
use std::sync::Mutex;
use std::time::SystemTime;
use tauri::{AppHandle, Emitter, Manager};

/// Told to the window when an observation lands: the whole report, as the
/// `theming` command answers it, so one parser reads both.
pub const THEMING_CHANGED: &str = "theming_changed";

/// What the `theming` command answers: the decision, and what was seen after
/// the last wallpaper.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    #[serde(flatten)]
    pub decision: theming::Decision,
    /// `None` until a wallpaper was set since the application started, or
    /// when the chosen strategy has nothing to watch.
    pub observed: Option<theming::Observation>,
}

/// The last observation. Kept in memory only: it describes this session.
#[derive(Default)]
pub struct Observed(Mutex<Option<theming::Observation>>);

impl Observed {
    pub fn report(&self, decision: theming::Decision) -> Report {
        // An observation made under another owner says nothing about this one.
        let observed = decision.evidence.as_ref().and_then(|_| self.get());
        Report { decision, observed }
    }

    fn get(&self) -> Option<theming::Observation> {
        self.0.lock().ok().and_then(|last| last.clone())
    }

    fn set(&self, observation: Option<theming::Observation>) {
        if let Ok(mut last) = self.0.lock() {
            *last = observation;
        }
    }
}

/// A wallpaper was set at `since` by `setter` (`None`: it failed). Decide
/// again — a shell may have started or switched theme since — and, when the
/// chosen owner can be watched, watch it, decide once more if it followed (so
/// the report carries its new accent), then tell the window.
///
/// Returns at once: the watch can take [`theming::WAIT`], and nothing that
/// set the wallpaper should wait for it.
pub fn after_wallpaper(app: &AppHandle, setter: Option<String>, since: SystemTime) {
    let Some(setter) = setter else { return };
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let Ok(decision) = tokio::task::spawn_blocking(theming::detect).await else {
            return;
        };
        let observation = match decision.evidence.clone() {
            None => None,
            Some(evidence) => tokio::task::spawn_blocking(move || {
                theming::watch(&evidence, &setter, since, theming::WAIT)
            })
            .await
            .ok(),
        };
        // Decide once more once the owner had its chance: the accent it shows
        // was read before it rewrote its colours, and the interface wants
        // the new one (THM-10).
        let decision = match observation {
            Some(theming::Observation::Followed { .. }) => {
                tokio::task::spawn_blocking(theming::detect)
                    .await
                    .unwrap_or(decision)
            }
            _ => decision,
        };
        let observed = app.state::<Observed>();
        observed.set(observation);
        if let Err(error) = app.emit(THEMING_CHANGED, observed.report(decision)) {
            eprintln!("warn: could not emit {THEMING_CHANGED} — {error}");
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_report_is_the_decision_with_what_was_seen_beside_it() {
        let observed = Observed::default();
        observed.set(Some(theming::Observation::NotFollowed {
            owner: "DankMaterialShell".into(),
            waited_ms: 10_000,
        }));
        let decision = theming::detect();
        let has_evidence = decision.evidence.is_some();
        let json = serde_json::to_value(observed.report(decision)).unwrap();
        assert!(json["chosen"].is_string(), "the decision is flattened in");
        // Only an owner that can be watched carries an observation.
        assert_eq!(json["observed"].is_object(), has_evidence);
    }
}
