//! Which displays this machine has, and which of them are on.
//!
//! **Asked of the compositor, not of the windowing toolkit.** Tauri's monitor
//! list — like every toolkit's — holds only the outputs the compositor has
//! *enabled*. A second screen that is plugged in and switched off is exactly
//! what someone checking this list wants to see, and only the compositor knows
//! about it.
//!
//! There is no common way to ask, so this is one adapter per compositor, each
//! a program and a parser:
//!
//! | Compositor | Asked with                    |
//! | ---------- | ----------------------------- |
//! | niri       | `niri msg --json outputs`     |
//! | Hyprland   | `hyprctl -j monitors all`     |
//! | sway       | `swaymsg -t get_outputs -r`   |
//! | KDE Plasma | `kscreen-doctor -j`           |
//! | X11        | `xrandr --query`              |
//!
//! ⚠️ **To be tested.** Only niri has been run against a real session. The
//! others are parsed from their documented output, and each parser has a test
//! on a sample of it — the shape is pinned, the program is not proven.
//!
//! ⚠️ **GNOME is missing, and it is the gap that matters most**: it is one of
//! the most widely used desktops. Mutter has no command line for this; it
//! answers `org.gnome.Mutter.DisplayConfig.GetCurrentState` over D-Bus, which
//! the backend already speaks. Until then a GNOME session gets "cannot be
//! asked yet" (see `docs/requirements.md`, DEC-13).

use std::process::Command;

use serde::{Deserialize, Serialize};

/// One output the compositor knows about.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Display {
    /// The connector: `HDMI-A-2`, `eDP-1`.
    pub name: String,
    /// Make and model, when the compositor gives them.
    pub model: Option<String>,
    /// Whether it is showing anything.
    pub enabled: bool,
    /// What it is showing. `None` for one that is off.
    pub mode: Option<Mode>,
}

/// What an enabled output is showing.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Mode {
    pub width: u32,
    pub height: u32,
    /// In hertz. `None` when the compositor does not say.
    pub refresh: Option<f32>,
    /// The output's scale factor, when there is one.
    pub scale: Option<f32>,
}

/// The compositors this can ask.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Compositor {
    Niri,
    Hyprland,
    Sway,
    Kde,
    X11,
}

impl Compositor {
    pub const ALL: [Compositor; 5] = [
        Compositor::Niri,
        Compositor::Hyprland,
        Compositor::Sway,
        Compositor::Kde,
        Compositor::X11,
    ];

    /// What a setting or the interface spells.
    pub fn name(self) -> &'static str {
        match self {
            Compositor::Niri => "niri",
            Compositor::Hyprland => "hyprland",
            Compositor::Sway => "sway",
            Compositor::Kde => "kde",
            Compositor::X11 => "x11",
        }
    }

    pub fn from_name(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|each| each.name() == name)
    }

    /// The compositor of a session, when it is one of these.
    ///
    /// The desktop name first; X11 only as the last resort, because a Wayland
    /// session can carry `DISPLAY` too (XWayland) and xrandr there describes
    /// XWayland's idea of the screens, not the compositor's.
    pub fn detect(session: &crate::Session) -> Option<Self> {
        let desktop = session.desktop.as_deref().unwrap_or("").to_lowercase();
        let named = [
            ("niri", Compositor::Niri),
            ("hyprland", Compositor::Hyprland),
            ("sway", Compositor::Sway),
            ("kde", Compositor::Kde),
            ("plasma", Compositor::Kde),
        ]
        .into_iter()
        .find(|(word, _)| desktop.contains(word))
        .map(|(_, compositor)| compositor);

        named.or_else(|| (session.kind.as_deref() == Some("x11")).then_some(Compositor::X11))
    }

    fn command(self) -> (&'static str, &'static [&'static str]) {
        match self {
            Compositor::Niri => ("niri", &["msg", "--json", "outputs"]),
            Compositor::Hyprland => ("hyprctl", &["-j", "monitors", "all"]),
            Compositor::Sway => ("swaymsg", &["-t", "get_outputs", "-r"]),
            Compositor::Kde => ("kscreen-doctor", &["-j"]),
            Compositor::X11 => ("xrandr", &["--query"]),
        }
    }

    fn parse(self, output: &str) -> Result<Vec<Display>, String> {
        match self {
            Compositor::Niri => parse_niri(output),
            Compositor::Hyprland => parse_hyprland(output),
            Compositor::Sway => parse_sway(output),
            Compositor::Kde => parse_kde(output),
            Compositor::X11 => Ok(parse_xrandr(output)),
        }
    }
}

/// Ask the compositor for its outputs.
///
/// Sorted with the enabled ones first, then by name, so the list does not
/// reshuffle between two looks.
pub fn displays(compositor: Compositor) -> Result<Vec<Display>, String> {
    let (program, args) = compositor.command();
    let output = Command::new(program)
        .args(args)
        .output()
        .map_err(|error| format!("could not run {program}: {error}"))?;
    if !output.status.success() {
        return Err(format!(
            "{program} failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }

    let mut found = compositor.parse(&String::from_utf8_lossy(&output.stdout))?;
    found.sort_by(|a, b| b.enabled.cmp(&a.enabled).then_with(|| a.name.cmp(&b.name)));
    Ok(found)
}

fn model_of(make: Option<&str>, model: Option<&str>) -> Option<String> {
    let joined = [make, model]
        .into_iter()
        .flatten()
        .map(str::trim)
        .filter(|part| !part.is_empty() && *part != "Unknown")
        .collect::<Vec<_>>()
        .join(" ");
    (!joined.is_empty()).then_some(joined)
}

// ─── niri ─────────────────────────────────────────────────────────────────────

#[derive(Deserialize)]
struct NiriOutput {
    name: String,
    make: Option<String>,
    model: Option<String>,
    modes: Vec<NiriMode>,
    /// An index into `modes`; `null` for an output that is off.
    current_mode: Option<usize>,
    logical: Option<NiriLogical>,
}

#[derive(Deserialize)]
struct NiriMode {
    width: u32,
    height: u32,
    /// In millihertz.
    refresh_rate: u32,
}

#[derive(Deserialize)]
struct NiriLogical {
    scale: f32,
}

fn parse_niri(json: &str) -> Result<Vec<Display>, String> {
    let outputs: std::collections::BTreeMap<String, NiriOutput> =
        serde_json::from_str(json).map_err(|error| format!("unreadable niri answer: {error}"))?;

    Ok(outputs
        .into_values()
        .map(|output| {
            let mode = output
                .current_mode
                .and_then(|index| output.modes.get(index))
                .map(|mode| Mode {
                    width: mode.width,
                    height: mode.height,
                    refresh: Some(mode.refresh_rate as f32 / 1000.0),
                    scale: output.logical.as_ref().map(|logical| logical.scale),
                });
            Display {
                model: model_of(output.make.as_deref(), output.model.as_deref()),
                enabled: mode.is_some(),
                name: output.name,
                mode,
            }
        })
        .collect())
}

// ─── Hyprland ─────────────────────────────────────────────────────────────────

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct HyprMonitor {
    name: String,
    make: Option<String>,
    model: Option<String>,
    width: u32,
    height: u32,
    refresh_rate: f32,
    scale: f32,
    #[serde(default)]
    disabled: bool,
}

fn parse_hyprland(json: &str) -> Result<Vec<Display>, String> {
    let monitors: Vec<HyprMonitor> = serde_json::from_str(json)
        .map_err(|error| format!("unreadable hyprctl answer: {error}"))?;

    Ok(monitors
        .into_iter()
        .map(|monitor| Display {
            model: model_of(monitor.make.as_deref(), monitor.model.as_deref()),
            enabled: !monitor.disabled,
            mode: (!monitor.disabled).then_some(Mode {
                width: monitor.width,
                height: monitor.height,
                refresh: Some(monitor.refresh_rate),
                scale: Some(monitor.scale),
            }),
            name: monitor.name,
        })
        .collect())
}

// ─── sway ─────────────────────────────────────────────────────────────────────

#[derive(Deserialize)]
struct SwayOutput {
    name: String,
    make: Option<String>,
    model: Option<String>,
    active: bool,
    current_mode: Option<SwayMode>,
    scale: Option<f32>,
}

#[derive(Deserialize)]
struct SwayMode {
    width: u32,
    height: u32,
    /// In millihertz.
    refresh: u32,
}

fn parse_sway(json: &str) -> Result<Vec<Display>, String> {
    let outputs: Vec<SwayOutput> = serde_json::from_str(json)
        .map_err(|error| format!("unreadable swaymsg answer: {error}"))?;

    Ok(outputs
        .into_iter()
        .map(|output| Display {
            model: model_of(output.make.as_deref(), output.model.as_deref()),
            enabled: output.active,
            mode: output
                .current_mode
                .filter(|_| output.active)
                .map(|mode| Mode {
                    width: mode.width,
                    height: mode.height,
                    refresh: Some(mode.refresh as f32 / 1000.0),
                    // sway reports -1 for an inactive output's scale.
                    scale: output.scale.filter(|scale| *scale > 0.0),
                }),
            name: output.name,
        })
        .collect())
}

// ─── KDE Plasma ───────────────────────────────────────────────────────────────

#[derive(Deserialize)]
struct KdeScreen {
    outputs: Vec<KdeOutput>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct KdeOutput {
    name: String,
    model: Option<String>,
    enabled: bool,
    connected: bool,
    current_mode_id: Option<String>,
    #[serde(default)]
    modes: Vec<KdeMode>,
    scale: Option<f32>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct KdeMode {
    id: String,
    refresh_rate: f32,
    size: KdeSize,
}

#[derive(Deserialize)]
struct KdeSize {
    width: u32,
    height: u32,
}

fn parse_kde(json: &str) -> Result<Vec<Display>, String> {
    let screen: KdeScreen = serde_json::from_str(json)
        .map_err(|error| format!("unreadable kscreen-doctor answer: {error}"))?;

    Ok(screen
        .outputs
        .into_iter()
        // KDE lists every connector the card has; an empty one is not a display.
        .filter(|output| output.connected)
        .map(|output| {
            let mode = output
                .current_mode_id
                .as_ref()
                .filter(|_| output.enabled)
                .and_then(|id| output.modes.iter().find(|mode| &mode.id == id))
                .map(|mode| Mode {
                    width: mode.size.width,
                    height: mode.size.height,
                    refresh: Some(mode.refresh_rate),
                    scale: output.scale,
                });
            Display {
                model: model_of(None, output.model.as_deref()),
                enabled: output.enabled,
                name: output.name,
                mode,
            }
        })
        .collect())
}

// ─── X11 ──────────────────────────────────────────────────────────────────────

/// `xrandr --query` is text: a header line per output, then its modes.
///
/// ```text
/// HDMI-1 connected primary 2560x1440+0+0 (normal left inverted …) 597mm x 336mm
///    2560x1440     59.95*+
/// eDP-1 connected (normal left inverted right x axis y axis)
///    1920x1080     60.00 +
/// DP-1 disconnected (normal left inverted right x axis y axis)
/// ```
///
/// A connected output with a geometry (`WxH+X+Y`) is on; connected without one
/// is off; disconnected is not a display.
fn parse_xrandr(text: &str) -> Vec<Display> {
    let mut found: Vec<Display> = Vec::new();

    for line in text.lines() {
        if line.starts_with(char::is_whitespace) {
            // A mode line: the current one carries a `*` on its rate.
            let Some(current) = found.last_mut().and_then(|display| display.mode.as_mut()) else {
                continue;
            };
            if let Some(rate) = line
                .split_whitespace()
                .skip(1)
                .find(|token| token.contains('*'))
            {
                current.refresh = rate.trim_end_matches(['*', '+']).parse().ok();
            }
            continue;
        }

        let mut words = line.split_whitespace();
        let (Some(name), Some(state)) = (words.next(), words.next()) else {
            continue;
        };
        if state != "connected" {
            continue;
        }
        let mode = words
            .find(|word| word.contains('x') && word.contains('+'))
            .and_then(|geometry| {
                let (size, _) = geometry.split_once('+')?;
                let (width, height) = size.split_once('x')?;
                Some(Mode {
                    width: width.parse().ok()?,
                    height: height.parse().ok()?,
                    refresh: None,
                    scale: None,
                })
            });
        found.push(Display {
            name: name.to_owned(),
            model: None,
            enabled: mode.is_some(),
            mode,
        });
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Trimmed from the bench: a 32:9 Samsung on, the laptop panel off.
    const NIRI: &str = r#"{
        "HDMI-A-2": {"name":"HDMI-A-2","make":"Samsung Electric Company","model":"C49RG9x",
            "serial":"H4ZN700343","physical_size":[1190,340],
            "modes":[{"width":3840,"height":1080,"refresh_rate":59968,"is_preferred":true},
                     {"width":5120,"height":1440,"refresh_rate":29978,"is_preferred":false}],
            "current_mode":1,"is_custom_mode":false,"vrr_supported":false,"vrr_enabled":false,
            "logical":{"x":1920,"y":0,"width":5120,"height":1440,"scale":1.0,"transform":"Normal"}},
        "LVDS-1": {"name":"LVDS-1","make":"Samsung Display Corp.","model":"0x4C48","serial":null,
            "physical_size":[310,170],
            "modes":[{"width":1920,"height":1080,"refresh_rate":60000,"is_preferred":true}],
            "current_mode":null,"is_custom_mode":false,"vrr_supported":false,"vrr_enabled":false,
            "logical":null}
    }"#;

    #[test]
    fn niri_says_which_output_is_off() {
        let found = parse_niri(NIRI).unwrap();
        let samsung = found.iter().find(|d| d.name == "HDMI-A-2").unwrap();
        assert!(samsung.enabled);
        assert_eq!(
            samsung.model.as_deref(),
            Some("Samsung Electric Company C49RG9x")
        );
        let mode = samsung.mode.as_ref().unwrap();
        assert_eq!((mode.width, mode.height), (5120, 1440));
        assert!((mode.refresh.unwrap() - 29.978).abs() < 0.001);
        assert_eq!(mode.scale, Some(1.0));

        let panel = found.iter().find(|d| d.name == "LVDS-1").unwrap();
        assert!(!panel.enabled);
        assert_eq!(panel.mode, None);
    }

    #[test]
    fn hyprland_lists_a_disabled_monitor() {
        let json = r#"[
            {"id":0,"name":"DP-1","description":"Dell U2720Q","make":"Dell Inc.","model":"DELL U2720Q",
             "width":3840,"height":2160,"refreshRate":59.997,"x":0,"y":0,"scale":1.5,"disabled":false},
            {"id":-1,"name":"eDP-1","description":"","make":"","model":"",
             "width":1920,"height":1080,"refreshRate":60.0,"x":0,"y":0,"scale":1.0,"disabled":true}
        ]"#;
        let found = parse_hyprland(json).unwrap();
        assert!(found[0].enabled);
        assert_eq!(found[0].mode.as_ref().unwrap().scale, Some(1.5));
        assert!(!found[1].enabled);
        assert_eq!(found[1].mode, None);
        assert_eq!(found[1].model, None);
    }

    #[test]
    fn sway_takes_active_as_enabled() {
        let json = r#"[
            {"name":"DP-2","make":"LG Electronics","model":"27GL850","active":true,"scale":1.0,
             "current_mode":{"width":2560,"height":1440,"refresh":143933}},
            {"name":"HDMI-A-1","make":"Unknown","model":"Unknown","active":false,"scale":-1.0}
        ]"#;
        let found = parse_sway(json).unwrap();
        let mode = found[0].mode.as_ref().unwrap();
        assert!((mode.refresh.unwrap() - 143.933).abs() < 0.001);
        assert!(!found[1].enabled);
        assert_eq!(found[1].model, None, "\"Unknown\" is not a model");
    }

    #[test]
    fn kde_skips_empty_connectors() {
        let json = r#"{"outputs":[
            {"name":"DP-1","model":"LG HDR 4K","enabled":true,"connected":true,"currentModeId":"2",
             "scale":1.25,"modes":[{"id":"1","refreshRate":30.0,"size":{"width":3840,"height":2160}},
                                   {"id":"2","refreshRate":60.0,"size":{"width":3840,"height":2160}}]},
            {"name":"eDP-1","model":"","enabled":false,"connected":true,"currentModeId":"1",
             "modes":[{"id":"1","refreshRate":60.0,"size":{"width":1920,"height":1080}}]},
            {"name":"HDMI-1","enabled":false,"connected":false,"modes":[]}
        ]}"#;
        let found = parse_kde(json).unwrap();
        assert_eq!(found.len(), 2);
        assert_eq!(found[0].mode.as_ref().unwrap().refresh, Some(60.0));
        assert!(!found[1].enabled);
        assert_eq!(found[1].mode, None);
    }

    #[test]
    fn xrandr_reads_geometry_as_on_and_its_absence_as_off() {
        let text = "Screen 0: minimum 8 x 8, current 2560 x 1440, maximum 32767 x 32767
HDMI-1 connected primary 2560x1440+0+0 (normal left inverted right x axis y axis) 597mm x 336mm
   2560x1440     59.95*+  74.97
   1920x1080     60.00
eDP-1 connected (normal left inverted right x axis y axis)
   1920x1080     60.00 +
DP-1 disconnected (normal left inverted right x axis y axis)
";
        let found = parse_xrandr(text);
        assert_eq!(found.len(), 2);
        let mode = found[0].mode.as_ref().unwrap();
        assert_eq!((mode.width, mode.height), (2560, 1440));
        assert_eq!(mode.refresh, Some(59.95));
        assert!(!found[1].enabled);
    }

    #[test]
    fn detects_the_compositor_from_the_session() {
        let session = |desktop: &str, kind: &str| crate::Session {
            desktop: (!desktop.is_empty()).then(|| desktop.to_owned()),
            kind: (!kind.is_empty()).then(|| kind.to_owned()),
        };
        assert_eq!(
            Compositor::detect(&session("niri", "wayland")),
            Some(Compositor::Niri)
        );
        assert_eq!(
            Compositor::detect(&session("Hyprland", "wayland")),
            Some(Compositor::Hyprland)
        );
        assert_eq!(
            Compositor::detect(&session("KDE", "wayland")),
            Some(Compositor::Kde)
        );
        assert_eq!(
            Compositor::detect(&session("XFCE", "x11")),
            Some(Compositor::X11)
        );
        // GNOME on Wayland: not one of these yet, and not X11 either.
        assert_eq!(Compositor::detect(&session("GNOME", "wayland")), None);
    }

    #[test]
    fn names_round_trip() {
        for compositor in Compositor::ALL {
            assert_eq!(Compositor::from_name(compositor.name()), Some(compositor));
        }
        assert_eq!(Compositor::from_name("gnome"), None);
    }

    /// The bench itself: niri must answer, and say the panel is off.
    #[test]
    #[ignore = "needs a running niri session"]
    fn asks_the_running_niri() {
        let found = displays(Compositor::Niri).unwrap();
        assert!(found.iter().any(|display| display.enabled));
        println!("{found:#?}");
    }
}
