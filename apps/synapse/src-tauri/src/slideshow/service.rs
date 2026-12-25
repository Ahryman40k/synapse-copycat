//! The rotation itself: a clock, a playlist, and what each tick does.
//!
//! ⚠️ **Runs with the window closed.** That is the whole reason this is here
//! and not in a component — a timer living in an Angular signal dies when the
//! tab is left, and a slideshow that stops when you look away is not one.
//!
//! What a tick does is [`advance`], which is a plain function over state and
//! takes its clock, its dice and its effects as arguments. The task in
//! [`run`] only supplies the real ones. That is what makes "on battery, hold
//! the image" testable without a battery.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use tokio::sync::Mutex;

use super::battery::{self, Power};
use super::state::{Slideshow, Step, WallpaperOutcome};
use super::store;
use crate::razer::state::RazerState;

/// What a tick decided to do. Reported so a test can assert on the decision
/// rather than on its consequences, and so the interface can say why nothing
/// moved.
#[derive(Debug, Clone, PartialEq)]
pub enum Tick {
    /// Off, or nothing in the playlist.
    Idle,
    /// Held because the machine is on its battery and was asked to hold.
    HeldOnBattery,
    /// Moved to this image.
    Showed(PathBuf),
    /// Moved, and the engine was stopped because the charge is below the floor.
    ShowedAndStoppedEngine(PathBuf),
    /// The picture could not be read — skipped rather than stopping the show.
    Skipped(PathBuf),
}

/// Everything a tick needs from the world, so a test can supply its own.
pub struct World<'a> {
    pub power: Power,
    /// Puts an image on the desktop, answering with what did it. `Err` is
    /// recorded and reported, never fatal.
    pub set_wallpaper: &'a mut dyn FnMut(&Path) -> Result<String, String>,
    /// Reads an image's colours. `None` means it could not be read.
    pub palette_of: &'a mut dyn FnMut(&Path) -> Option<Vec<String>>,
    /// Picks an index below the count, for shuffle.
    pub shuffle: &'a mut dyn FnMut(usize) -> usize,
}

/// One step of the show. Pure but for what `World` does.
///
/// Mutates `show.playing` so the caller can persist where it got to — a restart
/// that opened on the first image again would read as the arrangement having
/// been forgotten.
pub fn advance(show: &mut Slideshow, world: &mut World<'_>) -> Tick {
    if !show.enabled || show.playlist.is_empty() {
        return Tick::Idle;
    }

    if world.power.should_pause(show.on_battery.pause_rotation) {
        return Tick::HeldOnBattery;
    }

    let Some(next) = show.next(show.playing.as_deref(), &mut *world.shuffle) else {
        return Tick::Idle;
    };

    let shown = show_picture(show, next, world);
    if let Tick::Showed(next) = shown {
        if world
            .power
            .should_stop_engine(show.on_battery.stop_engine_below)
        {
            return Tick::ShowedAndStoppedEngine(next);
        }
        return Tick::Showed(next);
    }
    shown
}

/// A press of the transport: the show moves where it was told, now.
///
/// ⚠️ **Neither "off" nor the battery holds it.** Both are about the timer —
/// a rotation nobody asked for — and a press is someone asking. Paused, the
/// show still steps; it just does not move again on its own.
pub fn step(show: &mut Slideshow, step: Step, world: &mut World<'_>) -> Tick {
    match show.stepped(step, &mut *world.shuffle) {
        Some(target) => show_picture(show, target, world),
        None => Tick::Idle,
    }
}

/// Put one picture up: read its colours, set the desktop, remember where the
/// show is. `Showed` or `Skipped`, never anything else.
fn show_picture(show: &mut Slideshow, next: PathBuf, world: &mut World<'_>) -> Tick {
    // ⚠️ The palette first, the wallpaper second. If the picture cannot be read
    // we want to have changed nothing — setting the desktop and then failing to
    // light the room leaves the two disagreeing, which is worse than a skip.
    let Some(colours) = (world.palette_of)(&next) else {
        // Still recorded as where we are, or a broken file is retried forever
        // and the show never gets past it.
        show.playing = Some(next.clone());
        return Tick::Skipped(next);
    };

    show.last_wallpaper = Some(match (world.set_wallpaper)(&next) {
        Ok(setter) => WallpaperOutcome {
            setter: Some(setter),
            problem: None,
        },
        Err(error) => {
            eprintln!("warn: {} could not be shown — {error}", next.display());
            WallpaperOutcome {
                setter: None,
                problem: Some(error),
            }
        }
    });

    show.playing = Some(next.clone());
    let _ = colours;
    Tick::Showed(next)
}

/// The arrangement sent, with the position the rotation holds.
fn keep_position(mut sent: Slideshow, held: &Slideshow) -> Slideshow {
    sent.playing = held.playing.clone();
    // The rotation's report too: the window's copy can be older.
    sent.last_wallpaper = held.last_wallpaper.clone();
    sent
}

/// Told to the window after every rotation that moved: the whole show, as the
/// `slideshow` command answers it, so one parser reads both.
pub const SLIDESHOW_CHANGED: &str = "slideshow_changed";

/// The running slideshow: its state, and the task that ticks it.
pub struct Service {
    pub show: Arc<Mutex<Slideshow>>,
    path: Option<PathBuf>,
    /// When the picture last changed, or the show was started. The timer
    /// counts from here, so a picture chosen by hand gets its whole interval
    /// rather than whatever was left of the previous one's.
    since: std::sync::Mutex<std::time::Instant>,
}

impl Service {
    /// Load what was saved, or start from nothing.
    pub fn new() -> Self {
        let path = store::default_path();
        let show = path
            .as_deref()
            .map(store::load)
            .and_then(|loaded| match loaded {
                Ok(show) => Some(show),
                Err(store::LoadError::Absent) => None,
                Err(error) => {
                    // Reported, and then started fresh in memory — but never
                    // written over, so the file the user can still repair stays
                    // on disk.
                    eprintln!("warn: {error}");
                    None
                }
            })
            .unwrap_or_default();

        // What the palette cache keeps on disk follows the show from the
        // start, not only from the first edit.
        crate::wallpapers::palettes::keep_only(&show.playlist);

        Self {
            show: Arc::new(Mutex::new(show)),
            path,
            since: std::sync::Mutex::new(std::time::Instant::now()),
        }
    }

    pub async fn current(&self) -> Slideshow {
        self.show.lock().await.clone()
    }

    /// Replace the arrangement and write it down.
    ///
    /// ⚠️ **Except where the show is.** `playing` belongs to the rotation, not
    /// to the interface: the window sends back the whole show on every edit,
    /// carrying whatever `playing` it last heard of — and a tick may have
    /// moved on since. Taking the window's copy rewound the show at every
    /// reorder.
    pub async fn set(&self, show: Slideshow) {
        let mut held = self.show.lock().await;
        // Pressing play starts a whole interval, not the remains of one
        // counted while paused.
        if show.enabled && !held.enabled {
            self.restart_clock();
        }
        *held = keep_position(show, &held);
        crate::wallpapers::palettes::keep_only(&held.playlist);
        self.persist(&held);
    }

    /// Stop feeding a group. Answers whether it was fed — when it was not,
    /// nothing changed and nobody needs telling.
    pub async fn release(&self, group: crate::razer::engine::group::GroupId) -> bool {
        let mut held = self.show.lock().await;
        let before = held.targets.len();
        held.targets.retain(|each| *each != group);
        let released = held.targets.len() != before;
        if released {
            self.persist(&held);
        }
        released
    }

    fn persist(&self, show: &Slideshow) {
        let Some(path) = &self.path else { return };
        if let Err(error) = store::save(path, show) {
            // Not fatal: the show is running, and losing the arrangement on the
            // next launch is better than taking the window down now.
            eprintln!("warn: could not save the slideshow: {error}");
        }
    }

    /// Whether the timer has run out — the show is on and its interval has
    /// passed since the picture last changed.
    pub async fn due(&self) -> bool {
        let show = self.show.lock().await;
        show.enabled && self.elapsed() >= show.interval()
    }

    fn elapsed(&self) -> std::time::Duration {
        self.since
            .lock()
            .map_or(std::time::Duration::ZERO, |since| since.elapsed())
    }

    fn restart_clock(&self) {
        if let Ok(mut since) = self.since.lock() {
            *since = std::time::Instant::now();
        }
    }

    /// Tick once, against the real world.
    pub async fn tick(&self, state: &RazerState) -> Tick {
        self.apply(state, advance).await
    }

    /// A press of the transport, against the real world. The timer restarts:
    /// the picture chosen gets its whole interval.
    pub async fn step(&self, state: &RazerState, to: Step) -> Tick {
        self.apply(state, move |show, world| step(show, to, world))
            .await
    }

    /// Move the show with `decide`, then do what a move does: light the groups
    /// it feeds, stop the engine if asked, write it down.
    async fn apply(
        &self,
        state: &RazerState,
        decide: impl FnOnce(&mut Slideshow, &mut World<'_>) -> Tick,
    ) -> Tick {
        let mut show = self.show.lock().await;
        let fit = show.fit;
        let choice = show.setter.clone();

        let outcome = {
            let mut set = |path: &Path| {
                wallpaper::set_with(path, fit, &choice).map_err(|error| error.to_string())
            };
            let mut colours =
                |path: &Path| crate::wallpapers::palette_of(&path.display().to_string()).ok();
            let mut shuffle = |count: usize| {
                // Enough for picking a picture. A cryptographic source would be
                // a strange thing to reach for here.
                let nanos = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map_or(0, |since| since.subsec_nanos() as usize);
                nanos % count.max(1)
            };

            decide(
                &mut show,
                &mut World {
                    power: battery::read(),
                    set_wallpaper: &mut set,
                    palette_of: &mut colours,
                    shuffle: &mut shuffle,
                },
            )
        };

        if !matches!(outcome, Tick::Idle | Tick::HeldOnBattery) {
            self.restart_clock();
        }

        // The palette reaches the groups this show names, and no others.
        if let Tick::Showed(image) | Tick::ShowedAndStoppedEngine(image) = &outcome {
            if let Ok(colours) = crate::wallpapers::palette_of(&image.display().to_string()) {
                for group in &show.targets {
                    let _ = state.set_group_palette(*group, &colours, image).await;
                }
            }
        }

        if matches!(outcome, Tick::ShowedAndStoppedEngine(_)) {
            state.stop_all().await;
        }

        self.persist(&show);
        outcome
    }
}

/// Tick the show for as long as the process lives.
///
/// ⚠️ **Re-reads the interval every time round**, rather than holding a
/// `tokio::time::interval`. The reader can change "every X minutes" while it is
/// running, and an interval built once would keep the old period until a
/// restart — which reads as the setting having been ignored.
///
/// A minute is the shortest step it will take, so a show set to ten minutes
/// wakes ten times and does nothing nine of them. That is the price of noticing
/// a battery being unplugged without a second timer watching for it.
pub fn run(app: tauri::AppHandle) {
    tauri::async_runtime::spawn(async move {
        use tauri::Manager;
        let step = std::time::Duration::from_secs(60);

        loop {
            tokio::time::sleep(step).await;

            let service = app.state::<Arc<Service>>().inner().clone();
            if !service.due().await {
                continue;
            }

            let since = std::time::SystemTime::now();
            let moved = match service.tick(&app.state::<RazerState>()).await {
                Tick::Idle | Tick::HeldOnBattery => false,
                Tick::Skipped(image) => {
                    eprintln!("warn: skipped {}", image.display());
                    true
                }
                Tick::Showed(_) | Tick::ShowedAndStoppedEngine(_) => {
                    // A sweep's worth of thumbnails may have been written since
                    // the last one; this is the moment to drop the coldest.
                    crate::wallpapers::cache::evict();
                    // Did the desktop's colours follow? Checked off this loop.
                    let setter = service
                        .current()
                        .await
                        .last_wallpaper
                        .and_then(|outcome| outcome.setter);
                    crate::desktop_colours::after_wallpaper(&app, setter, since);
                    true
                }
            };

            // Without this the window never learns where the show is: it
            // reads the arrangement once, when the page opens.
            if moved {
                use tauri::Emitter;
                if let Err(error) = app.emit(SLIDESHOW_CHANGED, service.current().await) {
                    eprintln!("warn: could not emit {SLIDESHOW_CHANGED} — {error}");
                }
            }
        }
    });
}

impl Default for Service {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::slideshow::state::{OnBattery, Order, Step};

    fn show(playlist: &[&str]) -> Slideshow {
        Slideshow {
            enabled: true,
            playlist: playlist.iter().map(PathBuf::from).collect(),
            every_minutes: 10,
            ..Slideshow::default()
        }
    }

    fn tick(show: &mut Slideshow, power: Power) -> (Tick, Vec<PathBuf>) {
        let mut shown: Vec<PathBuf> = Vec::new();
        let outcome = {
            let mut set = |path: &Path| {
                shown.push(path.to_path_buf());
                Ok("test".to_owned())
            };
            let mut colours = |_: &Path| Some(vec!["#ff0000".to_owned()]);
            let mut shuffle = |_: usize| 0;
            advance(
                show,
                &mut World {
                    power,
                    set_wallpaper: &mut set,
                    palette_of: &mut colours,
                    shuffle: &mut shuffle,
                },
            )
        };
        (outcome, shown)
    }

    fn press(show: &mut Slideshow, to: Step, power: Power) -> (Tick, Vec<PathBuf>) {
        let mut shown: Vec<PathBuf> = Vec::new();
        let outcome = {
            let mut set = |path: &Path| {
                shown.push(path.to_path_buf());
                Ok("test".to_owned())
            };
            let mut colours = |_: &Path| Some(vec!["#ff0000".to_owned()]);
            let mut shuffle = |_: usize| 0;
            step(
                show,
                to,
                &mut World {
                    power,
                    set_wallpaper: &mut set,
                    palette_of: &mut colours,
                    shuffle: &mut shuffle,
                },
            )
        };
        (outcome, shown)
    }

    fn at(playing: &str) -> Slideshow {
        Slideshow {
            playing: Some(PathBuf::from(playing)),
            ..show(&["/a.jpg", "/b.jpg", "/c.jpg"])
        }
    }

    #[test]
    fn the_transport_goes_where_it_says() {
        let cases = [
            (Step::First, "/b.jpg", "/a.jpg"),
            (Step::Last, "/a.jpg", "/c.jpg"),
            (Step::Next, "/a.jpg", "/b.jpg"),
            (Step::Previous, "/c.jpg", "/b.jpg"),
            // Both ends wrap, as the rotation does.
            (Step::Next, "/c.jpg", "/a.jpg"),
            (Step::Previous, "/a.jpg", "/c.jpg"),
        ];
        for (to, from, expected) in cases {
            let mut held = at(from);
            let (outcome, shown) = press(&mut held, to.clone(), Power::Mains);
            assert_eq!(
                outcome,
                Tick::Showed(PathBuf::from(expected)),
                "{to:?} from {from}"
            );
            assert_eq!(shown, vec![PathBuf::from(expected)], "the desktop follows");
            assert_eq!(held.playing, Some(PathBuf::from(expected)));
        }
    }

    #[test]
    fn previous_goes_by_the_list_even_when_shuffled() {
        let mut held = Slideshow {
            order: Order::Shuffle,
            ..at("/b.jpg")
        };
        assert_eq!(
            press(&mut held, Step::Previous, Power::Mains).0,
            Tick::Showed(PathBuf::from("/a.jpg"))
        );
    }

    #[test]
    fn a_press_moves_a_paused_show_and_one_on_battery() {
        // Off and the battery hold the timer; a press is somebody asking.
        let mut paused = Slideshow {
            enabled: false,
            ..at("/a.jpg")
        };
        assert_eq!(
            press(
                &mut paused,
                Step::Next,
                Power::Battery { percent: Some(80) }
            )
            .0,
            Tick::Showed(PathBuf::from("/b.jpg"))
        );
    }

    #[test]
    fn a_click_on_a_picture_plays_that_picture() {
        let mut held = at("/a.jpg");
        let (outcome, shown) = press(&mut held, Step::To("/c.jpg".into()), Power::Mains);
        assert_eq!(outcome, Tick::Showed(PathBuf::from("/c.jpg")));
        assert_eq!(shown, vec![PathBuf::from("/c.jpg")], "the desktop follows");
        assert_eq!(held.playing, Some(PathBuf::from("/c.jpg")));
    }

    #[test]
    fn a_picture_no_longer_in_the_show_is_not_played() {
        let mut held = at("/a.jpg");
        assert_eq!(
            press(&mut held, Step::To("/gone.jpg".into()), Power::Mains).0,
            Tick::Idle
        );
        assert_eq!(held.playing, Some(PathBuf::from("/a.jpg")));
    }

    #[test]
    fn a_step_reads_as_a_word_or_as_a_path() {
        let next: Step = serde_json::from_str(r#""next""#).unwrap();
        assert_eq!(next, Step::Next);
        let to: Step = serde_json::from_str(r#"{"to":"/c.jpg"}"#).unwrap();
        assert_eq!(to, Step::To("/c.jpg".into()));
    }

    #[test]
    fn a_press_on_an_empty_show_does_nothing() {
        assert_eq!(
            press(&mut show(&[]), Step::First, Power::Mains).0,
            Tick::Idle
        );
    }

    #[tokio::test]
    async fn releasing_a_group_stops_feeding_it_and_says_whether_it_was_fed() {
        // No path: nothing is written to the reader's configuration.
        let mut held = show(&["/a.jpg"]);
        held.targets = vec![1, 2];
        let service = Service {
            show: Arc::new(Mutex::new(held)),
            path: None,
            since: std::sync::Mutex::new(std::time::Instant::now()),
        };

        assert!(service.release(1).await);
        assert_eq!(service.current().await.targets, vec![2]);
        assert!(
            !service.release(1).await,
            "not fed any more: nothing to say"
        );
    }

    #[test]
    fn saving_the_arrangement_does_not_rewind_the_show() {
        // The window last heard the show was on /a.jpg; a tick has since
        // moved it to /b.jpg; then the window saves a reorder.
        let mut held = show(&["/a.jpg", "/b.jpg", "/c.jpg"]);
        held.playing = Some(PathBuf::from("/b.jpg"));
        let mut sent = show(&["/c.jpg", "/a.jpg", "/b.jpg"]);
        sent.playing = Some(PathBuf::from("/a.jpg"));

        let kept = keep_position(sent, &held);
        assert_eq!(kept.playing, Some(PathBuf::from("/b.jpg")));
        assert_eq!(
            kept.playlist[0],
            PathBuf::from("/c.jpg"),
            "the reorder is taken"
        );
    }

    #[test]
    fn a_show_that_is_off_does_nothing() {
        let mut off = Slideshow {
            enabled: false,
            ..show(&["/a.jpg"])
        };
        assert_eq!(tick(&mut off, Power::Mains).0, Tick::Idle);
    }

    #[test]
    fn an_empty_playlist_does_nothing() {
        assert_eq!(tick(&mut show(&[]), Power::Mains).0, Tick::Idle);
    }

    #[test]
    fn a_tick_on_mains_moves_to_the_next_image() {
        let mut running = show(&["/a.jpg", "/b.jpg"]);
        let (outcome, shown) = tick(&mut running, Power::Mains);

        assert_eq!(outcome, Tick::Showed(PathBuf::from("/a.jpg")));
        assert_eq!(shown, vec![PathBuf::from("/a.jpg")]);
        assert_eq!(running.playing, Some(PathBuf::from("/a.jpg")));
    }

    #[test]
    fn the_show_holds_on_battery_when_asked() {
        let mut running = show(&["/a.jpg", "/b.jpg"]);
        let (outcome, shown) = tick(&mut running, Power::Battery { percent: Some(80) });

        assert_eq!(outcome, Tick::HeldOnBattery);
        assert!(shown.is_empty(), "the desktop was written to anyway");
        assert_eq!(
            running.playing, None,
            "it moved on while it was meant to hold"
        );
    }

    #[test]
    fn the_show_carries_on_when_the_battery_is_not_its_business() {
        let mut running = Slideshow {
            on_battery: OnBattery {
                pause_rotation: false,
                stop_engine_below: None,
            },
            ..show(&["/a.jpg", "/b.jpg"])
        };
        let (outcome, _) = tick(&mut running, Power::Battery { percent: Some(9) });

        assert_eq!(outcome, Tick::Showed(PathBuf::from("/a.jpg")));
    }

    #[test]
    fn a_low_battery_asks_for_the_engine_as_well() {
        let mut running = Slideshow {
            on_battery: OnBattery {
                pause_rotation: false,
                stop_engine_below: Some(20),
            },
            ..show(&["/a.jpg"])
        };
        let (outcome, _) = tick(&mut running, Power::Battery { percent: Some(11) });

        assert_eq!(
            outcome,
            Tick::ShowedAndStoppedEngine(PathBuf::from("/a.jpg"))
        );
    }

    #[test]
    fn an_unreadable_picture_is_skipped_and_not_retried_forever() {
        // Recorded as where we are even though it failed, or the show sticks on
        // a truncated download and never gets past it.
        let mut running = show(&["/broken.jpg", "/b.jpg"]);
        let mut shown: Vec<PathBuf> = Vec::new();
        let outcome = {
            let mut set = |path: &Path| {
                shown.push(path.to_path_buf());
                Ok("test".to_owned())
            };
            let mut colours = |_: &Path| None;
            let mut shuffle = |_: usize| 0;
            advance(
                &mut running,
                &mut World {
                    power: Power::Mains,
                    set_wallpaper: &mut set,
                    palette_of: &mut colours,
                    shuffle: &mut shuffle,
                },
            )
        };

        assert_eq!(outcome, Tick::Skipped(PathBuf::from("/broken.jpg")));
        assert!(
            shown.is_empty(),
            "the desktop was changed to a broken image"
        );
        assert_eq!(running.playing, Some(PathBuf::from("/broken.jpg")));
    }

    #[test]
    fn a_desktop_that_refuses_the_image_does_not_stop_the_show() {
        // Reported, but the show goes on: the wallpaper tool failing is not a
        // reason for the lights to stop following the pictures.
        let mut running = show(&["/a.jpg"]);
        let outcome = {
            let mut set = |_: &Path| Err("no setter here".to_owned());
            let mut colours = |_: &Path| Some(vec!["#ff0000".to_owned()]);
            let mut shuffle = |_: usize| 0;
            advance(
                &mut running,
                &mut World {
                    power: Power::Mains,
                    set_wallpaper: &mut set,
                    palette_of: &mut colours,
                    shuffle: &mut shuffle,
                },
            )
        };

        assert_eq!(outcome, Tick::Showed(PathBuf::from("/a.jpg")));
        // And said: a desktop that never changes must not look like a show
        // that is not running.
        assert_eq!(
            running.last_wallpaper,
            Some(WallpaperOutcome {
                setter: None,
                problem: Some("no setter here".into()),
            })
        );
    }

    #[test]
    fn a_wallpaper_set_says_what_set_it() {
        let mut running = show(&["/a.jpg"]);
        tick(&mut running, Power::Mains);
        assert_eq!(
            running.last_wallpaper.and_then(|outcome| outcome.setter),
            Some("test".to_owned())
        );
    }

    #[test]
    fn an_unknown_power_state_never_holds_the_show() {
        let mut running = show(&["/a.jpg"]);
        assert_eq!(
            tick(&mut running, Power::Unknown).0,
            Tick::Showed(PathBuf::from("/a.jpg"))
        );
    }

    #[test]
    fn a_shuffled_show_still_records_where_it_got_to() {
        let mut running = Slideshow {
            order: Order::Shuffle,
            ..show(&["/a.jpg", "/b.jpg", "/c.jpg"])
        };
        let (outcome, _) = tick(&mut running, Power::Mains);

        assert!(matches!(outcome, Tick::Showed(_)));
        assert!(running.playing.is_some());
    }
}
