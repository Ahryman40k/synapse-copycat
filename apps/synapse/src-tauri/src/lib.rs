pub mod capability;
mod commands;
mod desktop_colours;
mod discovery;
mod input;
mod legacy;
mod lifecycle;
mod mcp;
pub mod razer;
pub mod slideshow;
mod studio;
mod wallpapers;
mod watch;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Before anything reads a file or opens a webview: both look only under
    // the new name.
    legacy::carry_over();

    // Synchronous on purpose — see `main.rs`. Tauri's own runtime drives this
    // one await, so no second runtime is ever created.
    //
    // Never `expect` here: a missing daemon must not cost the user their
    // window. The state carries the failure and every command reports it.
    let state = tauri::async_runtime::block_on(razer::state::RazerState::new());
    // The slideshow reads what was arranged last time, before any window opens.
    let slideshow = std::sync::Arc::new(slideshow::service::Service::new());

    tauri::Builder::default()
        // Must be registered first: it decides whether this process is the one
        // that runs at all. A second launch hands its arguments here and dies,
        // which is what makes relaunching the binary a way back to the window
        // — the reliable one where there is no system tray.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            lifecycle::reveal(app);
        }))
        .setup(|app| {
            // Something other than the window can drive the lighting: the same
            // state, the same commands, over MCP on loopback.
            mcp::spawn(app.handle().clone());

            lifecycle::install(app)?;

            // Hotplug, forwarded for the window's whole life. The Twinkly
            // poller is not spawned here: the frontend owns that preference
            // and asserts it through `watch_twinkly` once it has read it.
            watch::spawn_razer(app.handle().clone());

            // ⚠️ The rotation ticks whether or not a window is open. That is
            // the point of it living here: a timer in a component dies when
            // the tab is left, and a slideshow that stops when you look away
            // is not one.
            slideshow::service::run(app.handle().clone());
            // Opens nothing until a running group reacts.
            input::start();

            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .manage(state)
        .manage(slideshow)
        .manage(studio::Library::load())
        .manage(watch::TwinklyWatch::default())
        .manage(desktop_colours::Observed::default())
        // The folder picker is the one native dialog this application needs.
        // `dialog:allow-open` in the capability, and nothing else — a save
        // dialog it has no use for is a permission it should not hold.
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            commands::devices,
            commands::twinkly_devices,
            commands::choose_wallpaper_folder,
            commands::wallpaper_bank,
            commands::wallpaper_thumbnail,
            commands::wallpaper_palette,
            commands::wallpaper_cache,
            commands::clear_wallpaper_cache,
            commands::slideshow,
            commands::set_slideshow,
            commands::step_slideshow,
            commands::input_access,
            commands::wallpaper_fits,
            commands::wallpaper_setters,
            commands::machine,
            commands::displays,
            commands::theming,
            commands::set_wallpaper,
            commands::watch_twinkly,
            commands::run_capability,
            commands::capabilities,
            // ── groups ──
            commands::groups,
            commands::unassigned_participants,
            commands::create_group,
            commands::rename_group,
            commands::set_group_members,
            commands::set_group_ambience,
            commands::set_group_cadence,
            commands::start_group,
            commands::stop_group,
            commands::remove_group,
            // ── the studio ──
            commands::compositions,
            commands::save_composition,
            commands::remove_composition,
            commands::set_group_composition,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        // `run` rather than the builder's, so the exit can be refused: closing
        // the last window must not take the engine with it — and so the one
        // exit that is real can stop the devices on the way out.
        .run(|app, event| lifecycle::keep_running(app, &event));
}
