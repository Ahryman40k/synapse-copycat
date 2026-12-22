//! Which desktop is running, as far as the session says.
//!
//! The setters already read `XDG_CURRENT_DESKTOP` to decide which of them
//! applies; this is the same reading, made visible. It is what lets a page say
//! "niri — nothing here can set the wallpaper" instead of only "nothing was
//! found", which reads as the application having looked in the wrong place.

use serde::Serialize;

/// What the session reports about itself.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    /// `niri`, `GNOME`, `KDE`, `Hyprland`… — `None` when nothing says.
    pub desktop: Option<String>,
    /// `wayland` or `x11` — `None` when the session does not say.
    pub kind: Option<String>,
}

/// Read the session from the process environment.
pub fn session() -> Session {
    session_from(|name| std::env::var(name).ok())
}

/// The same, over any lookup — so a test needs no real session.
///
/// `XDG_CURRENT_DESKTOP` first: it is the standard, and the variable the
/// setters already trust. It can be a list (`ubuntu:GNOME`), where the last
/// entry is the desktop itself and the first a vendor's flavour of it.
///
/// ⚠️ The compositors' own sockets are the fallback, for an application
/// started outside the session's environment (a systemd unit, a script) that
/// still inherits the compositor's socket variable.
pub fn session_from(lookup: impl Fn(&str) -> Option<String>) -> Session {
    let present = |name: &str| lookup(name).filter(|value| !value.is_empty());

    let desktop = present("XDG_CURRENT_DESKTOP")
        .and_then(|list| list.split(':').next_back().map(str::to_owned))
        .filter(|name| !name.is_empty())
        .or_else(|| present("XDG_SESSION_DESKTOP"))
        .or_else(|| present("HYPRLAND_INSTANCE_SIGNATURE").map(|_| "Hyprland".into()))
        .or_else(|| present("NIRI_SOCKET").map(|_| "niri".into()))
        .or_else(|| present("SWAYSOCK").map(|_| "sway".into()));

    let kind = present("XDG_SESSION_TYPE")
        .filter(|kind| kind == "wayland" || kind == "x11")
        .or_else(|| present("WAYLAND_DISPLAY").map(|_| "wayland".into()))
        .or_else(|| present("DISPLAY").map(|_| "x11".into()));

    Session { desktop, kind }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn env<'a>(pairs: &'a [(&'a str, &'a str)]) -> impl Fn(&str) -> Option<String> + 'a {
        move |name| {
            pairs
                .iter()
                .find(|(key, _)| *key == name)
                .map(|(_, value)| (*value).to_owned())
        }
    }

    #[test]
    fn reads_the_standard_variable() {
        // The session this was written on.
        let found = session_from(env(&[
            ("XDG_CURRENT_DESKTOP", "niri"),
            ("XDG_SESSION_TYPE", "wayland"),
        ]));
        assert_eq!(found.desktop.as_deref(), Some("niri"));
        assert_eq!(found.kind.as_deref(), Some("wayland"));
    }

    #[test]
    fn takes_the_desktop_itself_from_a_vendor_list() {
        let found = session_from(env(&[("XDG_CURRENT_DESKTOP", "ubuntu:GNOME")]));
        assert_eq!(found.desktop.as_deref(), Some("GNOME"));
    }

    #[test]
    fn falls_back_on_the_compositor_socket() {
        // Started outside the session's environment, still on Hyprland.
        let found = session_from(env(&[
            ("HYPRLAND_INSTANCE_SIGNATURE", "abc"),
            ("WAYLAND_DISPLAY", "wayland-1"),
        ]));
        assert_eq!(found.desktop.as_deref(), Some("Hyprland"));
        assert_eq!(found.kind.as_deref(), Some("wayland"));
    }

    #[test]
    fn says_nothing_rather_than_guessing() {
        let found = session_from(env(&[]));
        assert_eq!(
            found,
            Session {
                desktop: None,
                kind: None
            }
        );
    }
}
