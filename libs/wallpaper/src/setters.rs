use std::path::Path;
use std::process::Command;

use serde::{Deserialize, Serialize};

use crate::{Error, Result};

/// One command to run. Kept as data rather than run on the spot, so a test can
/// read what would happen without a desktop to happen on.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Step {
    pub program: String,
    pub args: Vec<String>,
}

impl Step {
    fn new(program: &str, args: &[String]) -> Self {
        Self {
            program: program.to_owned(),
            args: args.to_vec(),
        }
    }
}

/// Something that can put an image on the desktop.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Setter {
    /// DankMaterialShell — a Quickshell desktop shell, used with niri and
    /// Hyprland, that draws its own wallpaper layer over anything a
    /// general-purpose daemon would show. Driven through its IPC.
    Dms,
    /// GSettings. ⚠️ Two keys: writing only `picture-uri` means switching to a
    /// dark theme brings the old wallpaper back.
    Gnome,
    /// GSettings again, under Cinnamon's own schema: it does not read GNOME's
    /// keys, so writing those there changes nothing.
    Cinnamon,
    /// GSettings under MATE's schema, which takes a path rather than a URI.
    Mate,
    /// No setting to write. The shell evaluates a script over DBus.
    Kde,
    /// One property per monitor **and** per workspace, so the list has to be
    /// read before anything is written.
    Xfce,
    /// LXQt's desktop is PCManFM-Qt, which takes the wallpaper on its command
    /// line.
    Lxqt,
    /// sway draws the background itself (through swaybg) and takes it over
    /// its IPC — no daemon of ours to keep running.
    Sway,
    /// swww, renamed awww in 2025: the same client under its new name.
    Awww,
    /// The daemon used with tiling window managers.
    Swww,
    /// Hyprland's own. Wants the image preloaded before it is shown.
    Hyprpaper,
    /// The fallback everyone has. Sets the root window and nothing else knows.
    Feh,
}

/// How an image is made to cover a screen it does not match.
///
/// ⚠️ **Not every tool knows every mode**, and the vocabularies do not line up:
/// GNOME calls it `picture-options`, KDE a `FillMode` integer, feh a family of
/// `--bg-*` flags, swww a `--resize` argument, and hyprpaper nothing at all.
/// This is the common word; [`Setter::fits`] says which of them the tool in
/// front of you can actually honour, so an interface never offers a mode that
/// would be silently ignored.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Fit {
    /// Cover the screen, cropping whatever overflows. What most people mean.
    #[default]
    Fill,
    /// Fit the whole image inside, leaving bars where it does not reach.
    Contain,
    /// Stretch to the screen, changing the picture's proportions.
    Stretch,
    /// Original size, centred. Small images stay small.
    Centre,
    /// Repeat the image across the screen.
    Tile,
}

impl Fit {
    pub fn name(self) -> &'static str {
        match self {
            Self::Fill => "Fill",
            Self::Contain => "Contain",
            Self::Stretch => "Stretch",
            Self::Centre => "Centre",
            Self::Tile => "Tile",
        }
    }
}

impl Setter {
    /// In the order they are preferred. A session's own desktop first: setting
    /// a GNOME wallpaper behind GNOME's back leaves the two disagreeing, and
    /// GNOME wins the next time it repaints.
    pub fn all() -> &'static [Setter] {
        &[
            // A shell that draws its own wallpaper first: whatever else is set
            // is drawn underneath it, unseen.
            Setter::Dms,
            Setter::Gnome,
            Setter::Cinnamon,
            Setter::Mate,
            Setter::Kde,
            Setter::Xfce,
            Setter::Lxqt,
            Setter::Sway,
            Setter::Awww,
            Setter::Swww,
            Setter::Hyprpaper,
            Setter::Feh,
        ]
    }

    pub fn name(self) -> &'static str {
        match self {
            Setter::Dms => "DankMaterialShell",
            Setter::Gnome => "GNOME",
            Setter::Cinnamon => "Cinnamon",
            Setter::Mate => "MATE",
            Setter::Kde => "KDE Plasma",
            Setter::Xfce => "XFCE",
            Setter::Lxqt => "LXQt",
            Setter::Sway => "sway",
            Setter::Awww => "awww",
            Setter::Swww => "swww",
            Setter::Hyprpaper => "hyprpaper",
            Setter::Feh => "feh",
        }
    }

    /// The program that has to exist for this setter to be usable.
    pub fn program(self) -> &'static str {
        match self {
            Setter::Dms => "dms",
            Setter::Gnome | Setter::Cinnamon | Setter::Mate => "gsettings",
            Setter::Kde => "qdbus",
            Setter::Xfce => "xfconf-query",
            Setter::Lxqt => "pcmanfm-qt",
            Setter::Sway => "swaymsg",
            Setter::Awww => "awww",
            Setter::Swww => "swww",
            Setter::Hyprpaper => "hyprctl",
            Setter::Feh => "feh",
        }
    }

    /// Whether the desktop this belongs to is the one running.
    ///
    /// ⚠️ Having the binary is not enough for the three desktop ones.
    /// `gsettings` is installed on machines that have never run GNOME — it
    /// comes with glib — and writing GNOME's key there changes nothing anyone
    /// can see. The general-purpose tools have no desktop to belong to, so for
    /// them the binary *is* the answer.
    ///
    /// A shell is not a desktop name — DankMaterialShell runs on niri or
    /// Hyprland — so it belongs when its process is running.
    fn belongs_to(self, desktop: &str, running: &dyn Fn(&str) -> bool) -> bool {
        let desktop = desktop.to_lowercase();
        match self {
            Setter::Dms => running("dms"),
            // Budgie says `Budgie:GNOME` and reads GNOME's keys.
            Setter::Gnome => desktop.contains("gnome") || desktop.contains("unity"),
            Setter::Cinnamon => desktop.contains("cinnamon"),
            Setter::Mate => desktop.contains("mate"),
            Setter::Kde => desktop.contains("kde") || desktop.contains("plasma"),
            Setter::Xfce => desktop.contains("xfce"),
            Setter::Lxqt => desktop.contains("lxqt"),
            Setter::Sway => desktop.contains("sway"),
            // A daemon's client is useless without its daemon: `hyprctl`
            // is on every Hyprland, hyprpaper is not always running there.
            Setter::Awww => running("awww-daemon"),
            Setter::Swww => running("swww-daemon"),
            Setter::Hyprpaper => running("hyprpaper"),
            // Sets the X root window; nothing to be running but X.
            Setter::Feh => true,
        }
    }

    /// Whether this is a desktop that draws its own background, where nothing
    /// else drawn can be seen. sway is not one: it draws through swaybg, and a
    /// shell's layer goes over that.
    fn draws_the_desktop(self) -> bool {
        matches!(
            self,
            Setter::Gnome
                | Setter::Cinnamon
                | Setter::Mate
                | Setter::Kde
                | Setter::Xfce
                | Setter::Lxqt
        )
    }

    /// Find a setter by the name it shows.
    pub fn from_name(name: &str) -> Option<Self> {
        Self::all()
            .iter()
            .copied()
            .find(|setter| setter.name() == name)
    }

    /// Which fit modes this tool can honour.
    ///
    /// Reported rather than assumed, for the same reason `available` is: a
    /// control offering a mode the tool ignores is worse than one that does not
    /// offer it. Hyprpaper has no fit argument at all, so it answers with the
    /// single mode it always applies.
    pub fn fits(self) -> &'static [Fit] {
        match self {
            // Its own fill mode is a setting of the shell; the IPC takes only
            // the picture.
            Setter::Dms => &[Fit::Fill],
            // `picture-options`: wallpaper | centered | scaled | stretched |
            // zoom | spanned | none — the same vocabulary for all three.
            Setter::Gnome | Setter::Cinnamon | Setter::Mate => &[
                Fit::Fill,
                Fit::Contain,
                Fit::Stretch,
                Fit::Centre,
                Fit::Tile,
            ],
            // FillMode: 0 stretch, 1 preserve-aspect-fit, 2 preserve-aspect-crop,
            // 3 tile, 6 centred.
            Setter::Kde => &[
                Fit::Fill,
                Fit::Contain,
                Fit::Stretch,
                Fit::Centre,
                Fit::Tile,
            ],
            // image-style: 0 auto, 1 centered, 2 tiled, 3 stretched, 4 scaled, 5 zoomed.
            Setter::Xfce => &[
                Fit::Fill,
                Fit::Contain,
                Fit::Stretch,
                Fit::Centre,
                Fit::Tile,
            ],
            // --wallpaper-mode: stretch | fit | zoom | center | tile.
            // `bg <file> <mode>`: fill | fit | stretch | center | tile.
            Setter::Lxqt | Setter::Sway => &[
                Fit::Fill,
                Fit::Contain,
                Fit::Stretch,
                Fit::Centre,
                Fit::Tile,
            ],
            // --resize: crop | fit | no.
            Setter::Awww | Setter::Swww => &[Fit::Fill, Fit::Contain, Fit::Centre],
            // No argument: it scales to the output and that is that.
            Setter::Hyprpaper => &[Fit::Fill],
            // --bg-fill | --bg-max | --bg-scale | --bg-center | --bg-tile.
            Setter::Feh => &[
                Fit::Fill,
                Fit::Contain,
                Fit::Stretch,
                Fit::Centre,
                Fit::Tile,
            ],
        }
    }

    /// What this setter would run for an image. Data, so it can be read.
    ///
    /// ⚠️ XFCE is absent on purpose: its property paths have to be read from
    /// the running desktop first, so there is no static answer. See
    /// `xfce_steps`.
    pub fn steps(self, path: &Path, fit: Fit) -> Vec<Step> {
        let file = path.display().to_string();
        let uri = format!("file://{file}");
        // Asked for a mode the tool does not know, we apply the one it always
        // applies rather than passing a word it would reject. `fits` is what
        // stops an interface getting here in the first place.
        let fit = if self.fits().contains(&fit) {
            fit
        } else {
            self.fits()[0]
        };

        // GNOME's words for the fit, which Cinnamon and MATE share.
        let gnome_fit = match fit {
            Fit::Fill => "zoom",
            Fit::Contain => "scaled",
            Fit::Stretch => "stretched",
            Fit::Centre => "centered",
            Fit::Tile => "wallpaper",
        };

        match self {
            // A plain path, as its IPC argument.
            Setter::Dms => Step::new(
                "dms",
                &[
                    "ipc".into(),
                    "call".into(),
                    "wallpaper".into(),
                    "set".into(),
                    file,
                ],
            )
            .into_one(),

            Setter::Cinnamon => vec![
                Step::new(
                    "gsettings",
                    &[
                        "set".into(),
                        "org.cinnamon.desktop.background".into(),
                        "picture-uri".into(),
                        uri,
                    ],
                ),
                Step::new(
                    "gsettings",
                    &[
                        "set".into(),
                        "org.cinnamon.desktop.background".into(),
                        "picture-options".into(),
                        gnome_fit.into(),
                    ],
                ),
            ],

            // A path, not a URI: MATE's key is `picture-filename`.
            Setter::Mate => vec![
                Step::new(
                    "gsettings",
                    &[
                        "set".into(),
                        "org.mate.background".into(),
                        "picture-filename".into(),
                        file,
                    ],
                ),
                Step::new(
                    "gsettings",
                    &[
                        "set".into(),
                        "org.mate.background".into(),
                        "picture-options".into(),
                        gnome_fit.into(),
                    ],
                ),
            ],

            Setter::Lxqt => Step::new(
                "pcmanfm-qt",
                &[
                    format!("--set-wallpaper={file}"),
                    format!(
                        "--wallpaper-mode={}",
                        match fit {
                            Fit::Fill => "zoom",
                            Fit::Contain => "fit",
                            Fit::Stretch => "stretch",
                            Fit::Centre => "center",
                            Fit::Tile => "tile",
                        }
                    ),
                ],
            )
            .into_one(),

            // ⚠️ swaymsg joins its arguments into one command and sway parses
            // that again, so a path with a space must arrive quoted.
            Setter::Sway => Step::new(
                "swaymsg",
                &[
                    "output".into(),
                    "*".into(),
                    "bg".into(),
                    format!("\"{}\"", file.replace('"', "\\\"")),
                    match fit {
                        Fit::Fill => "fill",
                        Fit::Contain => "fit",
                        Fit::Stretch => "stretch",
                        Fit::Centre => "center",
                        Fit::Tile => "tile",
                    }
                    .into(),
                ],
            )
            .into_one(),

            Setter::Gnome => vec![
                Step::new(
                    "gsettings",
                    &[
                        "set".into(),
                        "org.gnome.desktop.background".into(),
                        "picture-uri".into(),
                        uri.clone(),
                    ],
                ),
                // The dark variant, separately. Without it, switching theme
                // brings the previous wallpaper back and it looks like the
                // change was refused.
                Step::new(
                    "gsettings",
                    &[
                        "set".into(),
                        "org.gnome.desktop.background".into(),
                        "picture-uri-dark".into(),
                        uri,
                    ],
                ),
                Step::new(
                    "gsettings",
                    &[
                        "set".into(),
                        "org.gnome.desktop.background".into(),
                        "picture-options".into(),
                        gnome_fit.into(),
                    ],
                ),
            ],

            Setter::Kde => vec![Step::new(
                "qdbus",
                &[
                    "org.kde.plasmashell".into(),
                    "/PlasmaShell".into(),
                    "org.kde.PlasmaShell.evaluateScript".into(),
                    kde_script(&file, fit),
                ],
            )],

            // Read first, then one write per property — see `xfce_steps`.
            Setter::Xfce => Vec::new(),

            // A path, not a URI: swww takes the file and chokes on `file://`.
            Setter::Awww | Setter::Swww => Step::new(
                self.program(),
                &[
                    "img".into(),
                    "--resize".into(),
                    match fit {
                        Fit::Contain => "fit",
                        Fit::Centre => "no",
                        _ => "crop",
                    }
                    .into(),
                    file,
                ],
            )
            .into_one(),

            Setter::Hyprpaper => vec![
                // Preloaded first, or the second command has nothing to show.
                Step::new(
                    "hyprctl",
                    &["hyprpaper".into(), "preload".into(), file.clone()],
                ),
                Step::new(
                    "hyprctl",
                    &["hyprpaper".into(), "wallpaper".into(), format!(",{file}")],
                ),
            ],

            Setter::Feh => Step::new(
                "feh",
                &[
                    match fit {
                        Fit::Fill => "--bg-fill",
                        Fit::Contain => "--bg-max",
                        Fit::Stretch => "--bg-scale",
                        Fit::Centre => "--bg-center",
                        Fit::Tile => "--bg-tile",
                    }
                    .into(),
                    file,
                ],
            )
            .into_one(),
        }
    }

    pub(crate) fn apply(self, path: &Path, fit: Fit) -> Result<()> {
        let steps = if self == Setter::Xfce {
            xfce_steps(path, fit)?
        } else {
            self.steps(path, fit)
        };

        for step in steps {
            run(self, &step)?;
        }
        Ok(())
    }
}

impl Step {
    fn into_one(self) -> Vec<Step> {
        vec![self]
    }
}

/// The script KDE's shell evaluates. Every desktop, every container.
fn kde_script(file: &str, fit: Fit) -> String {
    // FillMode: 0 stretch, 1 preserve-aspect-fit, 2 preserve-aspect-crop,
    // 3 tile, 6 centred.
    let mode = match fit {
        Fit::Stretch => 0,
        Fit::Contain => 1,
        Fit::Fill => 2,
        Fit::Tile => 3,
        Fit::Centre => 6,
    };
    format!(
        "var all = desktops(); for (var i = 0; i < all.length; i++) {{ \
         var d = all[i]; d.wallpaperPlugin = 'org.kde.image'; \
         d.currentConfigGroup = ['Wallpaper', 'org.kde.image', 'General']; \
         d.writeConfig('Image', 'file://{file}'); \
         d.writeConfig('FillMode', {mode}); }}"
    )
}

/// XFCE's writes, read from the desktop that is running.
///
/// ⚠️ One property per monitor and per workspace — `/backdrop/screen0/
/// monitorHDMI-1/workspace0/last-image` and one more for every other pair.
/// Writing a single hard-coded path changes one corner of one desktop, which
/// looks exactly like nothing happening.
fn xfce_steps(path: &Path, fit: Fit) -> Result<Vec<Step>> {
    let listed = Command::new("xfconf-query")
        .args(["-c", "xfce4-desktop", "-l"])
        .output()
        .map_err(|error| Error::Failed {
            setter: Setter::Xfce.name().into(),
            detail: error.to_string(),
        })?;

    let file = path.display().to_string();
    let properties = xfce_properties(&String::from_utf8_lossy(&listed.stdout));
    Ok(properties
        .clone()
        .into_iter()
        .map(|property| {
            Step::new(
                "xfconf-query",
                &[
                    "-c".into(),
                    "xfce4-desktop".into(),
                    "-p".into(),
                    property,
                    "-s".into(),
                    file.clone(),
                ],
            )
        })
        .chain(image_styles(&properties).into_iter().map(|property| {
            // image-style: 0 auto, 1 centered, 2 tiled, 3 stretched, 4 scaled,
            // 5 zoomed. One per monitor and workspace, like the image itself.
            Step::new(
                "xfconf-query",
                &[
                    "-c".into(),
                    "xfce4-desktop".into(),
                    "-p".into(),
                    property,
                    "-s".into(),
                    match fit {
                        Fit::Centre => "1",
                        Fit::Tile => "2",
                        Fit::Stretch => "3",
                        Fit::Contain => "4",
                        Fit::Fill => "5",
                    }
                    .into(),
                ],
            )
        }))
        .collect())
}

/// The style property beside each image property, same monitor and workspace.
fn image_styles(image_properties: &[String]) -> Vec<String> {
    image_properties
        .iter()
        .map(|property| property.replace("/last-image", "/image-style"))
        .collect()
}

/// The image properties among everything `xfconf-query -l` prints.
fn xfce_properties(listing: &str) -> Vec<String> {
    listing
        .lines()
        .map(str::trim)
        .filter(|line| line.ends_with("/last-image"))
        .map(str::to_owned)
        .collect()
}

fn run(setter: Setter, step: &Step) -> Result<()> {
    run_named(setter.name(), step)
}

/// Run a step for whoever is named — a setter, or the reader's own command.
pub(crate) fn run_named(name: &str, step: &Step) -> Result<()> {
    let output = Command::new(&step.program)
        .args(&step.args)
        .output()
        .map_err(|error| Error::Failed {
            setter: name.into(),
            detail: format!("{} — {error}", step.program),
        })?;

    if output.status.success() {
        return Ok(());
    }

    Err(Error::Failed {
        setter: name.into(),
        // What it said, not just that it failed: these tools explain
        // themselves and the message is the whole diagnosis.
        detail: String::from_utf8_lossy(&output.stderr).trim().to_owned(),
    })
}

/// Which setters this machine can actually use, most appropriate first.
pub fn available() -> Vec<Setter> {
    let desktop = std::env::var("XDG_CURRENT_DESKTOP").unwrap_or_default();
    available_on(&desktop, &running, &on_path)
}

/// The same, over any desktop, process list and `PATH` — so a test needs no
/// session.
///
/// **The desktop decides first.** A desktop that draws its own background —
/// GNOME, KDE, XFCE… — is the only one that can change it: what a shell or a
/// daemon draws goes on a layer that desktop does not show (GNOME has no
/// layer-shell at all), and the root window feh paints is hidden under it. So
/// there, its own setter is the whole answer, whatever else is running.
///
/// ⚠️ Found on a GNOME session: DankMaterialShell's systemd unit starts with
/// every session, not only niri's. Ranked first because it was running, it
/// took the picture, said yes, and nothing changed on screen.
///
/// Only on a compositor with no background of its own — niri, Hyprland,
/// sway — do the shells and daemons come in, in `Setter::all`'s order.
pub fn available_on(
    desktop: &str,
    running: &dyn Fn(&str) -> bool,
    installed: &dyn Fn(&str) -> bool,
) -> Vec<Setter> {
    let belongs = |setter: &Setter| setter.belongs_to(desktop, running);
    let usable = |setter: &Setter| installed(setter.program());

    let own: Vec<Setter> = Setter::all()
        .iter()
        .copied()
        .filter(|setter| setter.draws_the_desktop() && belongs(setter))
        .collect();
    if !own.is_empty() {
        return own.into_iter().filter(usable).collect();
    }

    Setter::all()
        .iter()
        .copied()
        .filter(|setter| !setter.draws_the_desktop() && belongs(setter) && usable(setter))
        .collect()
}

/// Whether a process of this name runs — read from `/proc`, so no `pgrep`
/// is needed. Only the current user's processes matter, and those are
/// readable.
pub fn running(name: &str) -> bool {
    let Ok(entries) = std::fs::read_dir("/proc") else {
        return false;
    };
    entries.flatten().any(|entry| {
        std::fs::read_to_string(entry.path().join("comm")).is_ok_and(|comm| comm.trim_end() == name)
    })
}

/// Whether a program is on `PATH`. Written out rather than shelling to `which`,
/// which is itself a program that may not be there.
pub fn on_path(program: &str) -> bool {
    let Ok(path) = std::env::var("PATH") else {
        return false;
    };

    std::env::split_paths(&path).any(|dir| dir.join(program).is_file())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn image() -> PathBuf {
        PathBuf::from("/home/you/Pictures/dusk.jpg")
    }

    #[test]
    fn gnome_writes_the_dark_variant_too() {
        // ⚠️ Without the second key, switching to a dark theme brings the
        // previous wallpaper back and the change looks refused.
        let steps = Setter::Gnome.steps(&image(), Fit::Fill);

        // Light, dark, and the fit mode — three writes, not two.
        assert_eq!(steps.len(), 3);
        assert!(steps[0].args.contains(&"picture-uri".to_owned()));
        assert!(steps[1].args.contains(&"picture-uri-dark".to_owned()));
    }

    #[test]
    fn gnome_wants_a_uri() {
        let steps = Setter::Gnome.steps(&image(), Fit::Fill);

        assert!(
            steps[0]
                .args
                .last()
                .unwrap()
                .starts_with("file:///home/you/"),
            "{:?}",
            steps[0].args
        );
    }

    #[test]
    fn swww_wants_a_path_and_not_a_uri() {
        // The mirror mistake of the one above, and just as quiet: swww takes
        // the file and refuses a `file://` it cannot open.
        let steps = Setter::Swww.steps(&image(), Fit::Fill);

        assert_eq!(
            steps[0].args,
            vec!["img", "--resize", "crop", "/home/you/Pictures/dusk.jpg"]
        );
    }

    #[test]
    fn hyprpaper_preloads_before_it_shows() {
        // The second command has nothing to show otherwise.
        let steps = Setter::Hyprpaper.steps(&image(), Fit::Fill);

        assert_eq!(steps.len(), 2);
        assert!(steps[0].args.contains(&"preload".to_owned()));
        assert_eq!(
            steps[1].args.last().unwrap(),
            ",/home/you/Pictures/dusk.jpg"
        );
    }

    #[test]
    fn kde_writes_every_desktop() {
        let steps = Setter::Kde.steps(&image(), Fit::Fill);
        let script = steps[0].args.last().unwrap();

        assert!(script.contains("desktops()"), "{script}");
        assert!(
            script.contains("file:///home/you/Pictures/dusk.jpg"),
            "{script}"
        );
    }

    #[test]
    fn xfce_has_no_static_answer() {
        // Its properties have to be read from the running desktop first.
        assert!(Setter::Xfce.steps(&image(), Fit::Fill).is_empty());
    }

    #[test]
    fn xfce_takes_every_monitor_and_every_workspace() {
        // ⚠️ One property per pair. Writing a single hard-coded path changes
        // one corner of one desktop, which looks exactly like nothing happened.
        let listing = "\
/backdrop/screen0/monitorHDMI-1/workspace0/last-image
/backdrop/screen0/monitorHDMI-1/workspace0/image-style
/backdrop/screen0/monitorHDMI-1/workspace1/last-image
/backdrop/screen0/monitoreDP-1/workspace0/last-image
/backdrop/single-workspace-mode";

        let found = xfce_properties(listing);

        assert_eq!(found.len(), 3, "{found:?}");
        assert!(found
            .iter()
            .all(|property| property.ends_with("/last-image")));
    }

    #[test]
    fn a_desktop_tool_needs_its_desktop_to_be_running() {
        // ⚠️ `gsettings` ships with glib and is on machines that have never
        // run GNOME. Writing GNOME's key there changes nothing anyone can see,
        // so having the binary cannot be the test.
        assert!(Setter::Gnome.belongs_to("ubuntu:GNOME", &nothing_runs));
        assert!(!Setter::Gnome.belongs_to("KDE", &nothing_runs));
        assert!(Setter::Kde.belongs_to("KDE", &nothing_runs));
        assert!(Setter::Xfce.belongs_to("XFCE", &nothing_runs));
        assert!(Setter::Lxqt.belongs_to("LXQt", &nothing_runs));
        assert!(Setter::Sway.belongs_to("sway", &nothing_runs));
        assert!(!Setter::Sway.belongs_to("niri", &nothing_runs));
    }

    fn nothing_runs(_: &str) -> bool {
        false
    }

    #[test]
    fn cinnamon_is_not_gnome() {
        // Cinnamon used to be handed GNOME's keys, which it does not read.
        assert!(!Setter::Gnome.belongs_to("X-Cinnamon", &nothing_runs));
        assert!(Setter::Cinnamon.belongs_to("X-Cinnamon", &nothing_runs));
        let steps = Setter::Cinnamon.steps(&image(), Fit::Fill);
        assert!(steps
            .iter()
            .all(|step| step.args[1] == "org.cinnamon.desktop.background"));
        assert_eq!(steps[0].args[3], "file:///home/you/Pictures/dusk.jpg");
    }

    #[test]
    fn mate_wants_a_path_under_its_own_schema() {
        assert!(Setter::Mate.belongs_to("MATE", &nothing_runs));
        let steps = Setter::Mate.steps(&image(), Fit::Contain);
        assert_eq!(
            steps[0].args,
            [
                "set",
                "org.mate.background",
                "picture-filename",
                "/home/you/Pictures/dusk.jpg"
            ]
        );
        assert_eq!(steps[1].args[3], "scaled");
    }

    #[test]
    fn a_shell_belongs_when_it_runs_whatever_the_desktop() {
        // DankMaterialShell on niri: the desktop says niri, the shell draws.
        assert!(Setter::Dms.belongs_to("niri", &|name| name == "dms"));
        assert!(!Setter::Dms.belongs_to("niri", &nothing_runs));
        assert_eq!(Setter::all()[0], Setter::Dms, "drawn over everything else");
        assert_eq!(
            Setter::Dms.steps(&image(), Fit::Fill)[0].args,
            [
                "ipc",
                "call",
                "wallpaper",
                "set",
                "/home/you/Pictures/dusk.jpg"
            ]
        );
    }

    #[test]
    fn sway_quotes_the_path_it_will_parse_again() {
        let spaced = PathBuf::from("/home/you/My Pictures/dusk.jpg");
        let steps = Setter::Sway.steps(&spaced, Fit::Tile);
        assert_eq!(
            steps[0].args,
            [
                "output",
                "*",
                "bg",
                "\"/home/you/My Pictures/dusk.jpg\"",
                "tile"
            ]
        );
    }

    #[test]
    fn lxqt_takes_it_on_the_command_line() {
        let steps = Setter::Lxqt.steps(&image(), Fit::Fill);
        assert_eq!(
            steps[0].args,
            [
                "--set-wallpaper=/home/you/Pictures/dusk.jpg",
                "--wallpaper-mode=zoom"
            ]
        );
    }

    #[test]
    fn awww_is_swww_under_its_new_name() {
        let awww = Setter::Awww.steps(&image(), Fit::Fill);
        let swww = Setter::Swww.steps(&image(), Fit::Fill);
        assert_eq!(awww[0].program, "awww");
        assert_eq!(awww[0].args, swww[0].args);
    }

    #[test]
    fn every_setter_is_found_by_its_name() {
        for setter in Setter::all() {
            assert_eq!(Setter::from_name(setter.name()), Some(*setter));
        }
    }

    #[test]
    fn a_general_purpose_tool_belongs_to_no_desktop() {
        // swww and feh are used *instead* of a desktop, so there is nothing
        // for them to match — the binary being there is the whole answer.
        assert!(Setter::Feh.belongs_to("", &nothing_runs));
        assert!(Setter::Feh.belongs_to("GNOME", &nothing_runs));
    }

    #[test]
    fn a_daemon_client_needs_its_daemon() {
        // hyprctl is on every Hyprland; hyprpaper is not always what draws.
        assert!(!Setter::Hyprpaper.belongs_to("Hyprland", &nothing_runs));
        assert!(Setter::Hyprpaper.belongs_to("Hyprland", &|name| name == "hyprpaper"));
        assert!(Setter::Swww.belongs_to("Hyprland", &|name| name == "swww-daemon"));
        assert!(Setter::Awww.belongs_to("niri", &|name| name == "awww-daemon"));
        assert!(!Setter::Awww.belongs_to("niri", &|name| name == "swww-daemon"));
    }

    #[test]
    fn on_gnome_only_gnome_sets_it_whatever_else_runs() {
        // The session this was found on: GNOME, with DankMaterialShell's unit
        // started anyway. Its IPC said yes and GNOME showed nothing new.
        let everything = |_: &str| true;
        assert_eq!(
            available_on("GNOME", &everything, &everything),
            [Setter::Gnome]
        );
        assert_eq!(
            available_on("KDE", &|name| name == "swww-daemon", &everything),
            [Setter::Kde]
        );
    }

    #[test]
    fn a_desktop_without_its_tool_finds_nothing_rather_than_a_stranger() {
        // No gsettings on a GNOME session is broken, and saying "nothing
        // found" is the truth — feh would paint a window no one sees.
        let none_installed = |_: &str| false;
        let runs_dms = |name: &str| name == "dms";
        assert!(available_on("GNOME", &runs_dms, &none_installed).is_empty());
    }

    #[test]
    fn on_a_bare_compositor_the_shell_comes_first() {
        let installed = |_: &str| true;
        let runs_dms = |name: &str| name == "dms";
        let found = available_on("niri", &runs_dms, &installed);
        assert_eq!(found[0], Setter::Dms);
        assert!(!found.contains(&Setter::Gnome));
        // sway draws its own through swaybg, and a shell goes over that.
        assert_eq!(available_on("sway", &runs_dms, &installed)[0], Setter::Dms);
        assert_eq!(
            available_on("sway", &nothing_runs, &installed)[0],
            Setter::Sway
        );
    }

    #[test]
    fn nothing_is_available_without_a_path() {
        // Not a case anyone meets, but it is what stops `on_path` from
        // reporting a program found in a directory named by an empty string.
        assert!(!on_path("definitely-not-a-program-anyone-has"));
    }

    #[test]
    fn every_tool_says_which_fits_it_knows() {
        // Reported, never assumed. An interface offering a mode the tool
        // ignores is the silent no-op this project keeps finding.
        for setter in Setter::all() {
            assert!(!setter.fits().is_empty(), "{} claims no fit", setter.name());
        }
        // Hyprpaper has no fit argument at all, so it answers with the one it
        // always applies rather than pretending to a choice.
        assert_eq!(Setter::Hyprpaper.fits(), &[Fit::Fill]);
        // swww's --resize has three values, so tile and stretch are absent.
        assert!(!Setter::Swww.fits().contains(&Fit::Tile));
    }

    #[test]
    fn an_unknown_fit_falls_back_rather_than_being_passed_through() {
        // Hyprpaper cannot tile. Asking it to must not put "tile" on a command
        // line it would reject — it applies what it always applies.
        let asked = Setter::Hyprpaper.steps(&image(), Fit::Tile);
        let always = Setter::Hyprpaper.steps(&image(), Fit::Fill);

        assert_eq!(asked, always);
    }

    #[test]
    fn feh_picks_its_flag_from_the_fit() {
        let flag = |fit| Setter::Feh.steps(&image(), fit)[0].args[0].clone();

        assert_eq!(flag(Fit::Fill), "--bg-fill");
        assert_eq!(flag(Fit::Contain), "--bg-max");
        assert_eq!(flag(Fit::Centre), "--bg-center");
        assert_eq!(flag(Fit::Tile), "--bg-tile");
    }
}
