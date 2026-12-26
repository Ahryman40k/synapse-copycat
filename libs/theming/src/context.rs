//! Stage 1 — what is true of this machine, as plain data.
//!
//! The only module that reads the machine, and it only reads: environment
//! variables, a few configuration files, the process list, `PATH`. Every
//! strategy downstream is a pure function of the [`Context`] built here, which
//! is what lets each of them be tested with a context written by hand.

use serde::Serialize;
use std::path::{Path, PathBuf};

/// The machine, as far as the context needs to ask it.
///
/// Four questions and no more. A test answers them from a table; [`System`]
/// answers them for real.
pub trait Probe {
    /// An environment variable, `None` when unset.
    fn var(&self, name: &str) -> Option<String>;
    /// A file's text, `None` when it cannot be read.
    fn read(&self, path: &Path) -> Option<String>;
    /// Whether a process of this name runs.
    fn running(&self, process: &str) -> bool;
    /// Whether a program is on `PATH`.
    fn installed(&self, program: &str) -> bool;
}

/// The real machine.
pub struct System;

impl Probe for System {
    fn var(&self, name: &str) -> Option<String> {
        std::env::var(name).ok()
    }
    fn read(&self, path: &Path) -> Option<String> {
        std::fs::read_to_string(path).ok()
    }
    fn running(&self, process: &str) -> bool {
        wallpaper::running(process)
    }
    fn installed(&self, program: &str) -> bool {
        wallpaper::on_path(program)
    }
}

/// The distribution, from `/etc/os-release`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Os {
    /// `arch`, `ubuntu`, `fedora`… — the machine-readable `ID`.
    pub id: String,
    /// `Arch Linux`, `Ubuntu 24.04.1 LTS`… — `PRETTY_NAME`, else `NAME`.
    pub name: String,
}

/// DankMaterialShell, when it runs.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Dms {
    /// `currentThemeName` from its settings — `dynamic` when its colours come
    /// from the wallpaper. `None` when the settings could not be read.
    pub theme: Option<String>,
    /// Where it writes the colours it derives (`dms-colors.json` in its
    /// cache) — what shows it followed. `None` when there is no home to put
    /// a cache in.
    pub colours: Option<PathBuf>,
    /// The `primary` of the scheme it last wrote there, `#rrggbb` — the
    /// colour its bar and the compositor's borders show. `None` when the file
    /// is missing or says something else. Stale under a fixed theme: the file
    /// is only rewritten by the dynamic one.
    pub primary: Option<String>,
}

/// matugen, when it is installed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Matugen {
    /// Whether `matugen/config.toml` exists. Without it matugen has no
    /// template to fill, and running it writes nothing anyone reads.
    pub configured: bool,
}

/// Everything the strategies may read. Nothing in it is computed from
/// anything else in it — the interpretations belong to the strategies.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Context {
    pub os: Option<Os>,
    /// The desktop and the session type, read as the wallpaper setters read
    /// them — one reading for both, so they cannot disagree.
    pub session: wallpaper::Session,
    /// `None` when DankMaterialShell does not run.
    pub dms: Option<Dms>,
    /// Plasma's "accent colour from wallpaper" — `None` when `kdeglobals`
    /// does not say (not KDE, or never changed).
    pub kde_accent_from_wallpaper: Option<bool>,
    /// Whether `gsettings` is there to write GNOME's accent colour.
    pub gsettings: bool,
    /// `None` when matugen is not installed.
    pub matugen: Option<Matugen>,
}

impl Context {
    /// Ask the machine.
    pub fn gather(probe: &dyn Probe) -> Context {
        let config = config_home(probe);
        Context {
            os: probe
                .read(Path::new("/etc/os-release"))
                .and_then(|text| os_release(&text)),
            session: wallpaper::session_from(|name| probe.var(name)),
            dms: probe.running("dms").then(|| {
                let colours =
                    cache_home(probe).map(|cache| cache.join("DankMaterialShell/dms-colors.json"));
                Dms {
                    theme: dms_theme(probe, config.as_deref()),
                    primary: colours
                        .as_deref()
                        .and_then(|file| probe.read(file))
                        .and_then(|text| dms_primary(&text)),
                    colours,
                }
            }),
            kde_accent_from_wallpaper: config
                .as_deref()
                .and_then(|config| probe.read(&config.join("kdeglobals")))
                .and_then(|text| kde_accent_from_wallpaper(&text)),
            gsettings: probe.installed("gsettings"),
            matugen: probe.installed("matugen").then(|| Matugen {
                configured: config.as_deref().is_some_and(|config| {
                    probe.read(&config.join("matugen/config.toml")).is_some()
                }),
            }),
        }
    }

    /// Whether the session's desktop is this one, whatever its case —
    /// `KDE`, `GNOME`, `Hyprland`.
    pub fn desktop_is(&self, name: &str) -> bool {
        self.session
            .desktop
            .as_deref()
            .is_some_and(|desktop| desktop.eq_ignore_ascii_case(name))
    }
}

/// `$XDG_CONFIG_HOME`, else `$HOME/.config`.
fn config_home(probe: &dyn Probe) -> Option<PathBuf> {
    probe
        .var("XDG_CONFIG_HOME")
        .filter(|dir| !dir.is_empty())
        .map(PathBuf::from)
        .or_else(|| {
            probe
                .var("HOME")
                .map(|home| PathBuf::from(home).join(".config"))
        })
}

/// `$XDG_CACHE_HOME`, else `$HOME/.cache`.
fn cache_home(probe: &dyn Probe) -> Option<PathBuf> {
    probe
        .var("XDG_CACHE_HOME")
        .filter(|dir| !dir.is_empty())
        .map(PathBuf::from)
        .or_else(|| {
            probe
                .var("HOME")
                .map(|home| PathBuf::from(home).join(".cache"))
        })
}

/// `ID` and `PRETTY_NAME` (or `NAME`) — values may be quoted.
fn os_release(text: &str) -> Option<Os> {
    let field = |key: &str| {
        text.lines()
            .find_map(|line| line.strip_prefix(key)?.strip_prefix('='))
            .map(|value| value.trim().trim_matches('"').to_owned())
            .filter(|value| !value.is_empty())
    };
    Some(Os {
        id: field("ID")?,
        name: field("PRETTY_NAME").or_else(|| field("NAME"))?,
    })
}

/// DMS keeps its settings under `DankMaterialShell/`; some installs link it
/// to `dms/`. Either is read.
fn dms_theme(probe: &dyn Probe, config: Option<&Path>) -> Option<String> {
    let config = config?;
    ["DankMaterialShell/settings.json", "dms/settings.json"]
        .iter()
        .find_map(|file| probe.read(&config.join(file)))
        .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
        .and_then(|settings| {
            settings
                .get("currentThemeName")?
                .as_str()
                .map(str::to_owned)
        })
}

/// `colors.<mode>.primary` in `dms-colors.json`, where `mode` is the file's
/// own `mode` (`dark` when absent). Only `#rrggbb` is kept: the interface
/// parses it again, but a fact that is not a colour is no fact.
fn dms_primary(text: &str) -> Option<String> {
    let file: serde_json::Value = serde_json::from_str(text).ok()?;
    let mode = file
        .get("mode")
        .and_then(|mode| mode.as_str())
        .unwrap_or("dark");
    let primary = file.get("colors")?.get(mode)?.get("primary")?.as_str()?;
    let hex = primary.strip_prefix('#')?;
    (hex.len() == 6 && hex.chars().all(|c| c.is_ascii_hexdigit()))
        .then(|| primary.to_ascii_lowercase())
}

/// `AccentColorFromWallpaper` in the `[General]` group of `kdeglobals`.
fn kde_accent_from_wallpaper(text: &str) -> Option<bool> {
    let mut general = false;
    for line in text.lines().map(str::trim) {
        if line.starts_with('[') {
            general = line == "[General]";
        } else if general {
            if let Some(value) = line.strip_prefix("AccentColorFromWallpaper=") {
                return Some(value.trim() == "true");
            }
        }
    }
    None
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use std::collections::HashMap;

    /// A machine written as a table.
    #[derive(Default)]
    pub struct Table {
        pub vars: HashMap<&'static str, &'static str>,
        pub files: HashMap<&'static str, &'static str>,
        pub processes: Vec<&'static str>,
        pub programs: Vec<&'static str>,
    }

    impl Probe for Table {
        fn var(&self, name: &str) -> Option<String> {
            self.vars.get(name).map(|value| value.to_string())
        }
        fn read(&self, path: &Path) -> Option<String> {
            self.files.get(path.to_str()?).map(|text| text.to_string())
        }
        fn running(&self, process: &str) -> bool {
            self.processes.contains(&process)
        }
        fn installed(&self, program: &str) -> bool {
            self.programs.contains(&program)
        }
    }

    #[test]
    fn the_bench_hyprland_with_dms_dynamic_and_matugen() {
        let table = Table {
            vars: HashMap::from([("HOME", "/home/you"), ("XDG_CURRENT_DESKTOP", "Hyprland")]),
            files: HashMap::from([
                (
                    "/etc/os-release",
                    "NAME=\"Arch Linux\"\nPRETTY_NAME=\"Arch Linux\"\nID=arch\n",
                ),
                (
                    "/home/you/.config/dms/settings.json",
                    r#"{"currentThemeName":"dynamic"}"#,
                ),
                (
                    "/home/you/.cache/DankMaterialShell/dms-colors.json",
                    r##"{"mode":"dark","colors":{"dark":{"primary":"#6FD2FF"},"light":{"primary":"#006686"}}}"##,
                ),
            ]),
            processes: vec!["dms"],
            programs: vec!["matugen"],
        };
        let context = Context::gather(&table);
        assert_eq!(
            context.os,
            Some(Os {
                id: "arch".into(),
                name: "Arch Linux".into()
            })
        );
        assert!(context.desktop_is("hyprland"));
        assert_eq!(
            context.dms,
            Some(Dms {
                theme: Some("dynamic".into()),
                colours: Some("/home/you/.cache/DankMaterialShell/dms-colors.json".into()),
                primary: Some("#6fd2ff".into()),
            })
        );
        assert_eq!(context.matugen, Some(Matugen { configured: false }));
        assert!(!context.gsettings);
    }

    #[test]
    fn the_primary_is_read_in_the_files_own_mode_and_only_as_rrggbb() {
        let light = r##"{"mode":"light","colors":{"dark":{"primary":"#6fd2ff"},"light":{"primary":"#006686"}}}"##;
        assert_eq!(dms_primary(light).as_deref(), Some("#006686"));
        let no_mode = r##"{"colors":{"dark":{"primary":"#6fd2ff"}}}"##;
        assert_eq!(dms_primary(no_mode).as_deref(), Some("#6fd2ff"));
        for odd in [
            r##"{"colors":{"dark":{"primary":"6fd2ff"}}}"##,
            r##"{"colors":{"dark":{"primary":"#6fd"}}}"##,
            r##"{"colors":{"dark":{"primary":"#zzzzzz"}}}"##,
            r##"{"colors":{}}"##,
            "not json",
        ] {
            assert_eq!(dms_primary(odd), None, "{odd}");
        }
    }

    #[test]
    fn dms_installed_but_not_running_is_not_there() {
        let table = Table {
            vars: HashMap::from([("HOME", "/home/you")]),
            files: HashMap::from([(
                "/home/you/.config/dms/settings.json",
                r#"{"currentThemeName":"dynamic"}"#,
            )]),
            ..Table::default()
        };
        assert_eq!(Context::gather(&table).dms, None);
    }

    #[test]
    fn xdg_config_home_wins_over_home() {
        let table = Table {
            vars: HashMap::from([("HOME", "/home/you"), ("XDG_CONFIG_HOME", "/cfg")]),
            files: HashMap::from([("/cfg/matugen/config.toml", "[config]")]),
            programs: vec!["matugen"],
            ..Table::default()
        };
        assert_eq!(
            Context::gather(&table).matugen,
            Some(Matugen { configured: true })
        );
    }

    #[test]
    fn kde_accent_is_read_from_the_general_group_only() {
        let text = "[Colors:View]\nAccentColorFromWallpaper=false\n[General]\nAccentColorFromWallpaper=true\n";
        assert_eq!(kde_accent_from_wallpaper(text), Some(true));
        assert_eq!(
            kde_accent_from_wallpaper("[General]\nColorScheme=BreezeDark\n"),
            None
        );
    }

    #[test]
    fn os_release_without_pretty_name_falls_back_to_name() {
        assert_eq!(
            os_release("ID=\"fedora\"\nNAME=Fedora Linux\n"),
            Some(Os {
                id: "fedora".into(),
                name: "Fedora Linux".into()
            })
        );
        assert_eq!(os_release("NAME=nothing\n"), None);
    }
}
