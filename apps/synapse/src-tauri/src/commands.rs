use tauri::State;

use crate::capability::{AnyCapabilityRequest, AnyCapabilityResponse};
use crate::discovery::TwinklyDevice;
use crate::razer::engine::ambience::Ambience;
use crate::razer::engine::cadence::Cadence;
use crate::razer::engine::composition::Composition;
use crate::razer::engine::group::{GroupError, GroupId, GroupStatus, ParticipantId};
use crate::wallpapers::WallpaperSetter;
use openrazer::{
    backend::{BackendError, DeviceBackend},
    dispatch::dispatch,
};

use crate::razer::{
    device::{Device, DeviceKind},
    state::RazerState,
};

/// Invoke any device capability by participant + typed request.
///
/// One command across every protocol: the request's discriminator decides
/// whether it goes to the platform Razer backend (DBus on Linux, REST on
/// Windows) or to a Twinkly over HTTP — see `capability.rs`. The first
/// argument is a `ParticipantId` (a Razer serial, or `twinkly-<mac>`), which
/// is why it is no longer called `serial`.
#[tauri::command]
pub async fn run_capability(
    participant: String,
    request: AnyCapabilityRequest,
    state: State<'_, RazerState>,
) -> Result<AnyCapabilityResponse, BackendError> {
    match request {
        AnyCapabilityRequest::Razer(request) => dispatch(state.backend()?, &participant, request)
            .await
            .map(AnyCapabilityResponse::Razer),
        AnyCapabilityRequest::Twinkly(request) => {
            state.strips().execute(&participant, request).await
        }
    }
}

/// List all connected device serials.
#[tauri::command]
pub async fn devices(state: State<'_, RazerState>) -> Result<Vec<Device>, BackendError> {
    let backend = state.backend()?;
    let serials = backend.list_devices().await?;
    Ok(enumerate(backend, &serials).await)
}

/// Every reported device, enriched. Shared by the `devices` command and the
/// hotplug watcher, so an event carries exactly what a fetch would answer.
pub(crate) async fn enumerate(backend: &dyn DeviceBackend, serials: &[String]) -> Vec<Device> {
    // Fetch misc info for all devices concurrently
    let futures: Vec<_> = serials
        .iter()
        .map(|serial| fetch_device(backend, serial))
        .collect();

    let results = futures::future::join_all(futures).await;

    // Log failures but don't abort — return whatever succeeded
    results
        .into_iter()
        .zip(serials.iter())
        .filter_map(|(result, serial)| match result {
            Ok(device) => Some(device),
            Err(e) => {
                eprintln!("warn: could not enrich device {serial}: {e}");
                None
            }
        })
        .collect()
}

async fn fetch_device(backend: &dyn DeviceBackend, serial: &str) -> Result<Device, BackendError> {
    let (name, type_str, vid_pid, image) = tokio::try_join!(
        backend.get_device_name(serial),
        backend.get_device_type(serial),
        backend.get_vid_pid(serial),
        backend.get_device_image(serial),
    )?;

    Ok(Device {
        serial: serial.to_owned(),
        name,
        kind: DeviceKind::from_type_str(&type_str),
        vendor_id: vid_pid.0,
        product_id: vid_pid.1,
        image,
    })
}

// ─── groups ───────────────────────────────────────────────────────────────────
//
// A group is a set of participants and one ambience across them. Every change
// here is written to disk before it returns, so what the interface sees is
// always what a restart would restore.

/// What the dashboard reads: every group, its participants, and how each of
/// them is actually going.
#[tauri::command]
pub async fn groups(state: State<'_, RazerState>) -> Result<Vec<GroupStatus>, BackendError> {
    Ok(state.groups().await)
}

/// Everything discoverable on the network that is not a Razer device.
///
/// A sweep on every call rather than a cached list: devices come and go, and a
/// list that is only refreshed at startup is wrong the moment someone plugs
/// something in. The sweep costs a couple of seconds and 254 small datagrams.
#[tauri::command]
pub async fn twinkly_devices(
    state: State<'_, RazerState>,
) -> Result<Vec<TwinklyDevice>, BackendError> {
    // An unreachable network answers an empty list here, not an error: the
    // dashboard shows what could be found, and "nothing" is what that is.
    Ok(crate::discovery::twinkly_devices(state.strips())
        .await
        .unwrap_or_else(|error| {
            eprintln!("warn: twinkly discovery failed — {error}");
            Vec::new()
        }))
}

/// Turn the Twinkly poller on or off — the backend half of the sources switch.
///
/// The interface holds the preference (it survives in its localStorage), so it
/// is the one that says. The backend must never sweep a network it was asked
/// to leave alone, which is why the poller cannot simply always run.
#[tauri::command]
pub async fn watch_twinkly(
    enabled: bool,
    app: tauri::AppHandle,
    watch: State<'_, crate::watch::TwinklyWatch>,
) -> Result<(), BackendError> {
    crate::watch::set_twinkly_watch(app, &watch, enabled).await;
    Ok(())
}

/// Ask for a folder of wallpapers.
///
/// `None` when the dialog was dismissed. Not an error: changing your mind is
/// not a failure, and reporting it as one makes the interface apologise for
/// something the user did on purpose.
#[tauri::command]
pub async fn choose_wallpaper_folder(
    app: tauri::AppHandle,
) -> Result<Option<String>, BackendError> {
    Ok(crate::wallpapers::choose_folder(&app))
}

/// Every image in the folders given, by name — **nothing decoded**.
///
/// ⚠️ This used to return a thumbnail and a palette per picture, which meant
/// opening every file twice and answering with ~36 KB of base64 apiece: a
/// 200-image folder was fifteen seconds and seven megabytes in one reply.
/// Neither a cache nor more threads makes that payload smaller — asking per
/// tile does. `wallpaper_thumbnail` is the second half.
#[tauri::command]
pub async fn wallpaper_bank(
    folders: Vec<String>,
) -> Result<Vec<crate::wallpapers::Listed>, BackendError> {
    // Reading directory entries is cheap, but it is still the filesystem, and
    // a network mount can make it anything but.
    tokio::task::spawn_blocking(move || crate::wallpapers::bank(&folders))
        .await
        .map_err(|error| BackendError::Protocol(error.to_string()))
}

/// One image's thumbnail, from the cache when there is one.
///
/// ⚠️ `spawn_blocking`, because decoding a 4K photograph on a tokio worker
/// stops every other command for as long as it takes.
#[tauri::command]
pub async fn wallpaper_thumbnail(path: String) -> Result<String, BackendError> {
    tokio::task::spawn_blocking(move || crate::wallpapers::thumbnail(&path))
        .await
        .map_err(|error| BackendError::Protocol(error.to_string()))?
        .map_err(BackendError::Protocol)
}

/// One image's palette, for the preview and for handing to a group.
#[tauri::command]
pub async fn wallpaper_palette(path: String) -> Result<Vec<String>, BackendError> {
    tokio::task::spawn_blocking(move || crate::wallpapers::palette_of(&path))
        .await
        .map_err(|error| BackendError::Protocol(error.to_string()))?
        .map_err(BackendError::Protocol)
}

/// What the thumbnail cache is holding, so a reader can see it and empty it.
#[tauri::command]
pub async fn wallpaper_cache() -> Result<crate::wallpapers::CacheSize, BackendError> {
    let (bytes, files) = crate::wallpapers::cache::size();
    Ok(crate::wallpapers::CacheSize { bytes, files })
}

/// Empty it. "Complete cache management" means being able to throw it away —
/// the show's palettes with the thumbnails: both are rebuilt from the pictures.
#[tauri::command]
pub async fn clear_wallpaper_cache() -> Result<(), BackendError> {
    crate::wallpapers::cache::clear()
        .and_then(|()| crate::wallpapers::palettes::clear())
        .map_err(|error| BackendError::Protocol(error.to_string()))
}

/// The whole slideshow: bank folders, playlist, timer, targets, conditions.
#[tauri::command]
pub async fn slideshow(
    service: State<'_, std::sync::Arc<crate::slideshow::service::Service>>,
) -> Result<crate::slideshow::state::Slideshow, BackendError> {
    Ok(service.current().await)
}

/// Replace it, and write it down.
///
/// ⚠️ One command for the lot rather than one per field. The playlist, the
/// order and the targets are read together by every tick, so setting them one
/// at a time would let a rotation land between two of them and play an
/// arrangement that never existed.
#[tauri::command]
pub async fn set_slideshow(
    show: crate::slideshow::state::Slideshow,
    service: State<'_, std::sync::Arc<crate::slideshow::service::Service>>,
    state: State<'_, RazerState>,
) -> Result<(), BackendError> {
    let before = service.current().await.targets;
    service.set(show).await;

    // A group that starts following takes the picture on the desktop now,
    // rather than waiting up to a whole interval for the next one — a toggle
    // that does nothing visible reads as a toggle that did not work.
    let after = service.current().await;
    let joined: Vec<GroupId> = after
        .targets
        .iter()
        .copied()
        .filter(|group| !before.contains(group))
        .collect();
    if let (Some(image), false) = (after.playing, joined.is_empty()) {
        let path = image.display().to_string();
        let colours = tokio::task::spawn_blocking(move || crate::wallpapers::palette_of(&path))
            .await
            .ok()
            .and_then(Result::ok);
        if let Some(colours) = colours {
            for group in joined {
                let _ = state.set_group_palette(group, &colours, &image).await;
            }
        }
    }
    Ok(())
}

/// Which fit modes the setter on this machine can actually honour.
///
/// Reported rather than assumed, for the same reason the setters themselves
/// are: offering a mode the tool ignores is the silent no-op this application
/// keeps finding. An empty answer means nothing here can set a wallpaper.
/// Follows the show's choice of setter.
#[tauri::command]
pub async fn wallpaper_fits(
    service: State<'_, std::sync::Arc<crate::slideshow::service::Service>>,
) -> Result<Vec<String>, BackendError> {
    Ok(service
        .current()
        .await
        .setter
        .fits()
        .iter()
        .map(|fit| format!("{fit:?}").to_lowercase())
        .collect())
}

/// Which wallpaper setters this application knows, found ones first.
#[tauri::command]
pub async fn wallpaper_setters() -> Result<Vec<WallpaperSetter>, BackendError> {
    Ok(crate::wallpapers::setters())
}

/// Put an image on the desktop, and say which setter did it.
///
/// ⚠️ Answers with an error when nothing here can — which is a real outcome on
/// a machine running a desktop none of the adapters know, and one the interface
/// has to be able to show rather than swallow.
#[tauri::command]
pub async fn set_wallpaper(
    path: String,
    fit: Option<wallpaper::Fit>,
    service: State<'_, std::sync::Arc<crate::slideshow::service::Service>>,
    app: tauri::AppHandle,
) -> Result<String, BackendError> {
    // The same way the rotation sets it — the show's choice — or the button
    // and the show would disagree about what "the desktop" is.
    let choice = service.current().await.setter;
    let since = std::time::SystemTime::now();
    // Absent means "however the tool would": a caller that does not care must
    // not have to know which of five words this desktop accepts.
    let setter = tokio::task::spawn_blocking(move || {
        wallpaper::set_with(
            std::path::Path::new(&path),
            fit.unwrap_or_default(),
            &choice,
        )
    })
    .await
    .map_err(|error| BackendError::Protocol(error.to_string()))?
    .map_err(|error| BackendError::Protocol(error.to_string()))?;
    crate::desktop_colours::after_wallpaper(&app, Some(setter.clone()), since);
    Ok(setter)
}

/// The devices no group has claimed. Not driven and not broken — worth showing,
/// since one omitted from the list reads as one the app failed to notice.
#[tauri::command]
pub async fn unassigned_participants(
    state: State<'_, RazerState>,
) -> Result<Vec<ParticipantId>, BackendError> {
    state.unassigned().await
}

#[tauri::command]
pub async fn create_group(
    name: String,
    members: Vec<ParticipantId>,
    ambience: Ambience,
    state: State<'_, RazerState>,
) -> Result<GroupId, GroupError> {
    state.create_group(name, members, ambience).await
}

#[tauri::command]
pub async fn rename_group(
    id: GroupId,
    name: String,
    state: State<'_, RazerState>,
) -> Result<(), GroupError> {
    state.rename_group(id, name).await
}

/// Replaces a group's membership.
///
/// Fails when a participant already belongs elsewhere, naming the group that
/// has it: two engines on one device would each keep undoing the other.
#[tauri::command]
pub async fn set_group_members(
    id: GroupId,
    members: Vec<ParticipantId>,
    state: State<'_, RazerState>,
) -> Result<(), GroupError> {
    state.set_group_members(id, members).await
}

/// Changes what a group shows. Takes effect at once on a running group.
///
/// ⚠️ **Other colours end the group's following the show.** A palette, a
/// rainbow or a fixed colour chosen for a group the show feeds would be
/// overwritten at the next picture — the reader's choice undone behind their
/// back. So choosing colours here is taken as choosing to stop following, and
/// the window is told. Motion, brightness and how the palette drifts are not
/// colours, and leave the following alone.
#[tauri::command]
pub async fn set_group_ambience(
    id: GroupId,
    ambience: Ambience,
    state: State<'_, RazerState>,
    service: State<'_, std::sync::Arc<crate::slideshow::service::Service>>,
    app: tauri::AppHandle,
) -> Result<(), GroupError> {
    let before = state.group_ambience(id).await;
    let recoloured = before.is_some_and(|before| !before.colour.same_colours(&ambience.colour));

    state.set_group_ambience(id, ambience).await?;

    if recoloured && service.release(id).await {
        announce(&app, &service).await;
    }
    Ok(())
}

// ── the studio ──────────────────────────────────────────────────────────────

/// The compositions saved in the studio, in the order they were first saved.
#[tauri::command]
pub async fn compositions(
    library: State<'_, crate::studio::Library>,
) -> Result<Vec<Composition>, String> {
    Ok(library.list().await)
}

/// Saves a composition under its name, replacing one of the same name.
#[tauri::command]
pub async fn save_composition(
    composition: Composition,
    library: State<'_, crate::studio::Library>,
) -> Result<(), String> {
    library.save(composition).await
}

#[tauri::command]
pub async fn remove_composition(
    name: String,
    library: State<'_, crate::studio::Library>,
) -> Result<(), String> {
    library.remove(&name).await
}

/// Gives a group a composition — a copy: editing the saved one later does not
/// reach it.
///
/// ⚠️ Like other colours (`set_group_ambience`), it ends the group's following
/// the show: the next picture would otherwise paint over it.
#[tauri::command]
pub async fn set_group_composition(
    id: GroupId,
    composition: Composition,
    state: State<'_, RazerState>,
    service: State<'_, std::sync::Arc<crate::slideshow::service::Service>>,
    app: tauri::AppHandle,
) -> Result<(), GroupError> {
    state.set_group_composition(id, composition).await?;
    if service.release(id).await {
        announce(&app, &service).await;
    }
    Ok(())
}

/// A press of the show's transport — first, previous, next, last.
///
/// Answers the show as it now stands, and tells the window too: another
/// window, or the dashboard's cards, learn it the way they learn a rotation.
#[tauri::command]
pub async fn step_slideshow(
    step: crate::slideshow::state::Step,
    service: State<'_, std::sync::Arc<crate::slideshow::service::Service>>,
    state: State<'_, RazerState>,
    app: tauri::AppHandle,
) -> Result<crate::slideshow::state::Slideshow, BackendError> {
    let since = std::time::SystemTime::now();
    let moved = service.step(&state, step).await;
    announce(&app, &service).await;
    if matches!(
        moved,
        crate::slideshow::service::Tick::Showed(_)
            | crate::slideshow::service::Tick::ShowedAndStoppedEngine(_)
    ) {
        let setter = service
            .current()
            .await
            .last_wallpaper
            .and_then(|outcome| outcome.setter);
        crate::desktop_colours::after_wallpaper(&app, setter, since);
    }
    Ok(service.current().await)
}

/// Tell the window where the show stands — the same event a rotation sends.
async fn announce(app: &tauri::AppHandle, service: &crate::slideshow::service::Service) {
    use tauri::Emitter;
    let event = crate::slideshow::service::SLIDESHOW_CHANGED;
    if let Err(error) = app.emit(event, service.current().await) {
        eprintln!("warn: could not emit {event} — {error}");
    }
}

/// Changes a group's rate. Applies on the next start.
#[tauri::command]
pub async fn set_group_cadence(
    id: GroupId,
    cadence: Cadence,
    state: State<'_, RazerState>,
) -> Result<(), GroupError> {
    state.set_group_cadence(id, cadence).await
}

#[tauri::command]
pub async fn start_group(id: GroupId, state: State<'_, RazerState>) -> Result<(), BackendError> {
    state.start_group(id).await
}

/// Stops a group. The devices keep the last frame: stopping an ambience and
/// going dark are two different requests.
#[tauri::command]
pub async fn stop_group(id: GroupId, state: State<'_, RazerState>) -> Result<(), BackendError> {
    state.stop_group(id).await;
    Ok(())
}

#[tauri::command]
pub async fn remove_group(id: GroupId, state: State<'_, RazerState>) -> Result<(), BackendError> {
    state.remove_group(id).await
}

/// What one participant can actually be asked to do.
///
/// The call every per-device control makes before it renders. Answers the
/// `type` names `run_capability` takes — so a control checks for the exact
/// string it would send — and the list is per **method**, not per interface:
/// a Goliathus publishes the chroma interface without `setWave`, so it is
/// offered a static colour and no wave.
///
/// Errors rather than answering an empty list when the device cannot be
/// reached. "Nothing is supported" and "I could not ask" look identical to an
/// interface that greys controls out, and only one of them is the hardware's
/// fault.
#[tauri::command]
pub async fn capabilities(
    participant: String,
    state: State<'_, RazerState>,
) -> Result<Vec<String>, BackendError> {
    state.capabilities(&participant).await
}

// ─── the machine ──────────────────────────────────────────────────────────────

/// Whether the OpenRazer daemon answers, and with what.
#[derive(Debug, serde::Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum DaemonStatus {
    /// It answered: its own version, and how many devices it reports.
    #[serde(rename_all = "camelCase")]
    Running { version: String, devices: usize },
    /// It did not, and why — the reason `RazerState` has carried since startup
    /// and that no screen showed until now.
    Unavailable { reason: String },
}

/// What the settings page reports about the machine underneath.
#[derive(Debug, serde::Serialize)]
pub struct Machine {
    pub desktop: wallpaper::Session,
    pub openrazer: DaemonStatus,
}

/// The desktop the session reports, and the state of the OpenRazer daemon —
/// what Polychromatic shows, so a reader can tell "no devices" from "nothing
/// is listening for them".
///
/// Twinkly is not here on purpose: it is a library built into this
/// application, not a program installed beside it, so the only thing worth
/// saying — how many strips the last sweep found — the interface already holds.
#[tauri::command]
pub async fn machine(state: State<'_, RazerState>) -> Result<Machine, BackendError> {
    let openrazer = match state.backend() {
        Err(error) => DaemonStatus::Unavailable {
            reason: error.to_string(),
        },
        Ok(backend) => match tokio::try_join!(backend.daemon_version(), backend.list_devices()) {
            Ok((version, serials)) => DaemonStatus::Running {
                version,
                devices: serials.len(),
            },
            // Connected at startup, silent now: the daemon stopped since.
            Err(error) => DaemonStatus::Unavailable {
                reason: error.to_string(),
            },
        },
    };

    Ok(Machine {
        desktop: wallpaper::session(),
        openrazer,
    })
}

/// The displays, as the compositor lists them — or why they cannot be listed.
#[derive(Debug, serde::Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum Displays {
    /// Asked and answered. `chosen` says whether the compositor was picked in
    /// the settings rather than detected — the interface says which.
    #[serde(rename_all = "camelCase")]
    Listed {
        compositor: String,
        chosen: bool,
        displays: Vec<wallpaper::Display>,
    },
    /// Nothing to ask: the session is none of the compositors known here, and
    /// nothing was chosen. The desktop is given so the page can name it.
    Unknown { desktop: Option<String> },
    /// The compositor did not answer — not running, or not that one.
    #[serde(rename_all = "camelCase")]
    Failed {
        compositor: String,
        chosen: bool,
        reason: String,
    },
}

/// List the displays, including the ones that are switched off.
///
/// `compositor` is the settings' choice (`niri`, `hyprland`…), `None` to
/// detect it from the session. A name this does not know is treated as no
/// choice rather than refused: a setting saved by a later version must not
/// break the page.
#[tauri::command]
pub async fn displays(compositor: Option<String>) -> Result<Displays, BackendError> {
    let chosen = compositor
        .as_deref()
        .and_then(wallpaper::Compositor::from_name);
    let session = wallpaper::session();
    let Some(asked) = chosen.or_else(|| wallpaper::Compositor::detect(&session)) else {
        return Ok(Displays::Unknown {
            desktop: session.desktop,
        });
    };

    // A child process and its output: off the async workers.
    let answer = tokio::task::spawn_blocking(move || wallpaper::displays(asked))
        .await
        .map_err(|error| BackendError::Transport(error.to_string()))?;

    Ok(match answer {
        Ok(displays) => Displays::Listed {
            compositor: asked.name().to_owned(),
            chosen: chosen.is_some(),
            displays,
        },
        Err(reason) => Displays::Failed {
            compositor: asked.name().to_owned(),
            chosen: chosen.is_some(),
            reason,
        },
    })
}

/// Who makes the desktop's colours follow the wallpaper on this machine, and
/// why — the context found, every strategy's verdict, the one chosen and the
/// role it gives Moodlight. The algorithm is `libs/theming`; this only runs it
/// off the async workers, since it reads `/proc` and a few files.
///
/// With it, what was seen after the last wallpaper Moodlight set: whether the
/// owner really followed (`desktop_colours`).
#[tauri::command]
pub async fn theming(
    observed: State<'_, crate::desktop_colours::Observed>,
) -> Result<crate::desktop_colours::Report, BackendError> {
    let decision = tokio::task::spawn_blocking(theming::detect)
        .await
        .map_err(|error| BackendError::Transport(error.to_string()))?;
    Ok(observed.report(decision))
}

#[cfg(test)]
mod machine_tests {
    use super::*;

    #[test]
    fn the_displays_report_has_the_shape_the_interface_validates() {
        let report = Displays::Listed {
            compositor: "niri".into(),
            chosen: false,
            displays: vec![
                wallpaper::Display {
                    name: "HDMI-A-2".into(),
                    model: Some("Samsung C49RG9x".into()),
                    enabled: true,
                    mode: Some(wallpaper::Mode {
                        width: 5120,
                        height: 1440,
                        refresh: Some(30.0),
                        scale: Some(1.0),
                    }),
                },
                wallpaper::Display {
                    name: "LVDS-1".into(),
                    model: None,
                    enabled: false,
                    mode: None,
                },
            ],
        };
        assert_eq!(
            serde_json::to_value(&report).unwrap(),
            serde_json::json!({
                "state": "listed", "compositor": "niri", "chosen": false,
                "displays": [
                    { "name": "HDMI-A-2", "model": "Samsung C49RG9x", "enabled": true,
                      "mode": { "width": 5120, "height": 1440, "refresh": 30.0, "scale": 1.0 } },
                    { "name": "LVDS-1", "model": null, "enabled": false, "mode": null }
                ]
            })
        );
        assert_eq!(
            serde_json::to_value(Displays::Unknown {
                desktop: Some("GNOME".into())
            })
            .unwrap(),
            serde_json::json!({ "state": "unknown", "desktop": "GNOME" })
        );
    }

    #[test]
    fn the_machine_report_has_the_shape_the_interface_validates() {
        let report = Machine {
            desktop: wallpaper::Session {
                desktop: Some("niri".into()),
                kind: Some("wayland".into()),
            },
            openrazer: DaemonStatus::Running {
                version: "3.12.4".into(),
                devices: 3,
            },
        };
        assert_eq!(
            serde_json::to_value(&report).unwrap(),
            serde_json::json!({
                "desktop": { "desktop": "niri", "kind": "wayland" },
                "openrazer": { "state": "running", "version": "3.12.4", "devices": 3 }
            })
        );

        let down = DaemonStatus::Unavailable {
            reason: "no bus".into(),
        };
        assert_eq!(
            serde_json::to_value(&down).unwrap(),
            serde_json::json!({ "state": "unavailable", "reason": "no bus" })
        );
    }
}

/// What the reaction channel can hear: whether presses are being read, from
/// which devices, or why not.
#[tauri::command]
pub async fn input_access() -> Result<crate::input::InputStatus, BackendError> {
    Ok(crate::input::status())
}
