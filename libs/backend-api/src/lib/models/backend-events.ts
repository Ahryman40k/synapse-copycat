import type { BackendCommands } from './backend-commands';

/**
 * What the backend pushes without being asked — Tauri events, by name.
 *
 * Each payload is exactly what the matching command answers, so the handler
 * that reads an event is the handler that reads a fetch, and neither side
 * invents a second shape for the same fact.
 *
 * The names are snake_case like the commands: they are Rust-side constants
 * (`src-tauri/src/watch.rs`), and one convention across both channels beats
 * two.
 */
export type BackendEvents = {
	/**
	 * OpenRazer hotplug — a device arrived or left, and this is the fresh
	 * list. Forwarded from the daemon's DBus signals, so it only ever fires
	 * in Tauri mode on Linux.
	 */
	devices_changed: BackendCommands['devices']['returnType'];

	/**
	 * A watch sweep found the network changed. Fires only while the Twinkly
	 * poller is on (`watch_twinkly`), and only when the list actually
	 * differs from the last one announced.
	 */
	twinkly_devices_changed: BackendCommands['twinkly_devices']['returnType'];

	/**
	 * The show rotated: the whole arrangement, as `slideshow` answers it, read
	 * for where it now is (`playing`). Fires after every rotation that moved,
	 * skipped pictures included — Tauri mode only, nothing rotates in a
	 * browser.
	 */
	slideshow_changed: BackendCommands['slideshow']['returnType'];

	/**
	 * What was seen after a wallpaper Moodlight set — whether the owner of the
	 * desktop's colours followed — with the decision made again, as `theming`
	 * answers it. Fires once per wallpaper, up to ten seconds after it, and
	 * only when the chosen owner can be watched. Tauri mode only.
	 */
	theming_changed: BackendCommands['theming']['returnType'];
};
