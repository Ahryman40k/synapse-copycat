//! What a slideshow is, and where it is written down.
//!
//! ⚠️ **Its own file, not `groups.json`.** `persistence::load` refuses the
//! whole file on `TooNew`, so a future change to the slideshow's shape would
//! cost the user their groups — two unrelated features sharing one version
//! number means either can lose the other. `slideshow.json` has its own.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use wallpaper::Fit;

use crate::razer::engine::group::GroupId;

/// Bumped when the shape changes in a way an older file cannot satisfy.
pub const VERSION: u32 = 1;

/// How long a slideshow may rest on one image. Below a minute is a strobe, not
/// a wallpaper; above a day it has stopped being a slideshow.
pub const MINUTES: std::ops::RangeInclusive<u32> = 1..=1440;

/// The order images are played in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Order {
    /// The playlist's own order, as arranged by hand.
    #[default]
    Listed,
    /// Reshuffled each time the list is exhausted, never repeating an image
    /// immediately — a fresh shuffle that opened on the picture just shown
    /// reads as the timer having failed.
    Shuffle,
}

/// A move asked for by hand — the show's transport buttons, or a click on a
/// picture of the playlist.
///
/// On the wire: `"first"`, `"previous"`, `"next"`, `"last"`, or
/// `{"to": "/path/of/the/picture.jpg"}`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Step {
    First,
    Previous,
    Next,
    Last,
    /// Straight to this picture. By path rather than by position: the list
    /// can be rearranged between the click and its arrival, and a position
    /// would then land on another picture.
    To(PathBuf),
}

/// What to stop when the machine is running on its battery.
///
/// Two thresholds because they buy different amounts. Pausing the rotation
/// saves one image decode every several minutes, which is almost nothing;
/// stopping the engine saves thirty frames a second across every device, which
/// is the whole cost. The first is a courtesy, the second is the economy.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OnBattery {
    /// Hold the current image while unplugged.
    pub pause_rotation: bool,
    /// Stop every group below this charge, which turns the devices off — a
    /// stopped group darkens its members, so there is no separate "and also
    /// switch the lights off" to get wrong. `None` never stops them.
    pub stop_engine_below: Option<u8>,
}

impl Default for OnBattery {
    fn default() -> Self {
        Self {
            pause_rotation: true,
            stop_engine_below: Some(20),
        }
    }
}

/// A slideshow: where the images come from, which ones play, and what they do.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Slideshow {
    /// Nothing rotates until this is on. Separate from an empty playlist so
    /// turning it off keeps the arrangement.
    pub enabled: bool,

    /// **The bank.** Folders to look in — every image found in them is
    /// available to the playlist. Derived from disk on every read: the
    /// directories are the state, their contents never are.
    ///
    /// ⚠️ Not recursive, deliberately. Descending turns "choose a folder" into
    /// "scan my home directory", which is a different thing to consent to.
    pub directories: Vec<PathBuf>,

    /// **The playlist.** An ordered subset of the bank — twenty photographs in
    /// the folder, five in the show.
    ///
    /// Paths, not indices, so rearranging a folder cannot silently reorder the
    /// show. A path that is no longer in the bank stays here and is reported
    /// missing rather than dropped: a removable drive that is unplugged is not
    /// the same event as a picture the user took out of the list.
    pub playlist: Vec<PathBuf>,

    /// Minutes on each image. Clamped to [`MINUTES`] when it is read.
    pub every_minutes: u32,

    pub order: Order,

    /// How the image is made to cover a screen it does not match.
    pub fit: Fit,

    /// **Groups the show feeds.** Each rotation pushes the new image's palette
    /// to these, and to nothing else.
    ///
    /// ⚠️ The relationship lives here rather than on the group's ambience. A
    /// group is fed because this show names it, not because its palette
    /// happens to have come from a picture once — so nothing is ever modified
    /// by a rotation the user did not point at it.
    pub targets: Vec<GroupId>,

    pub on_battery: OnBattery,

    /// Where the show currently is. Carried so a restart resumes rather than
    /// opening on the first image again, which reads as the arrangement having
    /// been forgotten.
    pub playing: Option<PathBuf>,

    /// **How the wallpaper is set**: found, named, or the reader's own
    /// command. Here rather than in the window's preferences because the
    /// rotation runs with no window open. Absent from a file written before
    /// it existed, which means "found".
    #[serde(default)]
    pub setter: wallpaper::Choice,

    /// What the last rotation's wallpaper came to — which tool set it, or why
    /// it could not. Without it a desktop that never changes looks like a
    /// show that is not running. The rotation's to write, never the window's.
    #[serde(default)]
    pub last_wallpaper: Option<WallpaperOutcome>,
}

/// One attempt at putting a picture on the desktop.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WallpaperOutcome {
    /// What set it, when it was set.
    pub setter: Option<String>,
    /// What went wrong, when it was not.
    pub problem: Option<String>,
}

/// What a first run answers over the IPC, before anything was arranged — and
/// therefore the one `Slideshow` nobody has checked. Written by hand because
/// the derive put `every_minutes` at 0, which the interface's contract (at
/// least one minute) refuses: the whole backgrounds page then showed nothing.
/// A default must respect its own wire contract.
impl Default for Slideshow {
    fn default() -> Self {
        Self {
            enabled: false,
            directories: Vec::new(),
            playlist: Vec::new(),
            // The figure the interface's own empty show starts from.
            every_minutes: 10,
            order: Order::default(),
            fit: Fit::default(),
            targets: Vec::new(),
            on_battery: OnBattery::default(),
            playing: None,
            setter: wallpaper::Choice::default(),
            last_wallpaper: None,
        }
    }
}

impl Slideshow {
    /// The interval, clamped. A file edited by hand cannot ask for a strobe.
    pub fn interval(&self) -> std::time::Duration {
        let minutes = self.every_minutes.clamp(*MINUTES.start(), *MINUTES.end());
        std::time::Duration::from_secs(u64::from(minutes) * 60)
    }

    /// What follows the image now playing, in the order asked for.
    ///
    /// Returns `None` only when the playlist is empty — a show of one image
    /// answers with that image, which is a still wallpaper rather than a fault.
    /// Where a press of the transport takes the show.
    ///
    /// **First, previous and last go by the list**, whatever the order: they
    /// are places in what the reader sees, and "previous" in a shuffle has no
    /// other meaning a reader could predict. **Next is the rotation's own
    /// next**, so pressing it is the timer, early. Both ends wrap, as the
    /// rotation does — previous from the first is the last.
    pub fn stepped(&self, step: Step, shuffle: &mut dyn FnMut(usize) -> usize) -> Option<PathBuf> {
        let count = self.playlist.len();
        if count == 0 {
            return None;
        }
        let current = self
            .playing
            .as_deref()
            .and_then(|path| self.playlist.iter().position(|p| p == path));
        let index = match step {
            Step::First => 0,
            Step::Last => count - 1,
            Step::Previous => current.map_or(count - 1, |index| (index + count - 1) % count),
            Step::Next => return self.next(self.playing.as_deref(), shuffle),
            // Only a picture of the show: one taken out meanwhile is not
            // played behind the reader's back.
            Step::To(path) => return self.playlist.iter().find(|p| **p == path).cloned(),
        };
        self.playlist.get(index).cloned()
    }

    pub fn next(
        &self,
        after: Option<&Path>,
        shuffle: &mut dyn FnMut(usize) -> usize,
    ) -> Option<PathBuf> {
        if self.playlist.is_empty() {
            return None;
        }
        if self.playlist.len() == 1 {
            return self.playlist.first().cloned();
        }

        let current = after.and_then(|path| self.playlist.iter().position(|p| p == path));

        match self.order {
            Order::Listed => {
                let next = current.map_or(0, |index| (index + 1) % self.playlist.len());
                self.playlist.get(next).cloned()
            }
            Order::Shuffle => {
                // Never the one just shown: a shuffle that repeats immediately
                // reads as the timer having failed rather than as chance.
                let count = self.playlist.len();
                let picked = shuffle(count);
                let picked = match current {
                    Some(now) if picked == now => (picked + 1) % count,
                    _ => picked,
                };
                self.playlist.get(picked).cloned()
            }
        }
    }
}

/// The file's shape, version first.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Saved {
    pub version: u32,
    #[serde(flatten)]
    pub slideshow: Slideshow,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_first_run_default_respects_the_wire_contract() {
        // The default is what a machine with no slideshow.json answers over
        // the IPC, and the interface refuses an interval below one minute.
        // The derive answered 0, and the backgrounds page showed nothing.
        assert!(MINUTES.contains(&Slideshow::default().every_minutes));
    }

    fn show(playlist: &[&str], order: Order) -> Slideshow {
        Slideshow {
            playlist: playlist.iter().map(PathBuf::from).collect(),
            order,
            ..Slideshow::default()
        }
    }

    /// Always the same index, so the shuffle is a decision rather than a die.
    fn fixed(index: usize) -> impl FnMut(usize) -> usize {
        move |count| index % count.max(1)
    }

    #[test]
    fn a_listed_show_advances_and_wraps() {
        let show = show(&["/a.jpg", "/b.jpg", "/c.jpg"], Order::Listed);
        let mut pick = fixed(0);

        assert_eq!(
            show.next(Some(Path::new("/a.jpg")), &mut pick),
            Some(PathBuf::from("/b.jpg"))
        );
        assert_eq!(
            show.next(Some(Path::new("/c.jpg")), &mut pick),
            Some(PathBuf::from("/a.jpg"))
        );
    }

    #[test]
    fn a_show_that_has_not_started_opens_on_the_first() {
        let show = show(&["/a.jpg", "/b.jpg"], Order::Listed);
        assert_eq!(
            show.next(None, &mut fixed(0)),
            Some(PathBuf::from("/a.jpg"))
        );
    }

    #[test]
    fn an_image_removed_from_the_playlist_does_not_strand_the_show() {
        // The picture playing is no longer listed — deleted from the list while
        // it was up. Without a fallback the show would stop rather than move on.
        let show = show(&["/a.jpg", "/b.jpg"], Order::Listed);
        assert_eq!(
            show.next(Some(Path::new("/gone.jpg")), &mut fixed(0)),
            Some(PathBuf::from("/a.jpg"))
        );
    }

    #[test]
    fn a_shuffle_never_repeats_the_image_just_shown() {
        // A shuffle that opens on the picture already up reads as the timer
        // having failed, not as chance.
        let show = show(&["/a.jpg", "/b.jpg", "/c.jpg"], Order::Shuffle);
        // The die insists on index 1, which is what is already playing.
        let mut pick = fixed(1);

        assert_ne!(
            show.next(Some(Path::new("/b.jpg")), &mut pick),
            Some(PathBuf::from("/b.jpg"))
        );
    }

    #[test]
    fn a_show_of_one_stays_on_it() {
        let show = show(&["/only.jpg"], Order::Shuffle);
        assert_eq!(
            show.next(Some(Path::new("/only.jpg")), &mut fixed(0)),
            Some(PathBuf::from("/only.jpg"))
        );
    }

    #[test]
    fn an_empty_playlist_has_nothing_to_play() {
        assert_eq!(show(&[], Order::Listed).next(None, &mut fixed(0)), None);
    }

    #[test]
    fn a_hand_edited_interval_cannot_ask_for_a_strobe() {
        let mut show = Slideshow {
            every_minutes: 0,
            ..Slideshow::default()
        };
        assert_eq!(show.interval().as_secs(), 60);

        show.every_minutes = 100_000;
        assert_eq!(show.interval().as_secs(), 1440 * 60);
    }

    #[test]
    fn the_default_protects_the_battery_before_anyone_asks() {
        let battery = OnBattery::default();
        assert!(battery.pause_rotation);
        assert_eq!(battery.stop_engine_below, Some(20));
    }
}
