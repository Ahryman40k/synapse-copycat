import type { Mock } from './mock';
import { emptySlideshow } from './slideshow';
import { browserTheming } from './mock-theming';
import { mockGroups } from './mock-groups';
import { mockStudio } from './mock-studio';
import { mockTwinkly } from './mock-twinkly';

/**
 * Answers for the commands a test or story does not exercise.
 *
 * `Mock` is deliberately **not** partial: it is derived from
 * `BackendCommands`, so adding a command makes every incomplete mock a
 * compile error, and that is the safety net root AGENTS.md §7 asks for. Adding
 * the group commands duly broke thirteen call sites at once.
 *
 * Most of those thirteen are a story about a settings page or a spec about a
 * device list, and they genuinely do not care about groups. Spreading this is
 * how they say so:
 *
 * ```ts
 * withMock({ ...unusedCommands(), devices: [ … ] })
 * ```
 *
 * The opt-out is visible in the call, which is the difference between this and
 * making `Mock` partial. And the application's own mock in `app.config.ts`
 * still lists everything, so the net stays taut where it matters: the next
 * command added will break *that* one, which is the one that has to answer.
 */
export function unusedCommands(): Mock {
	return {
		devices: [],
		twinkly_devices: [],
		choose_wallpaper_folder: null,
		wallpaper_bank: [],
		wallpaper_thumbnail: '',
		wallpaper_palette: [],
		wallpaper_cache: { bytes: 0, files: 0 },
		clear_wallpaper_cache: null,
		wallpaper_fits: [],
		wallpaper_setters: [],
		set_wallpaper: '',
		slideshow: emptySlideshow(),
		set_slideshow: null,
		step_slideshow: emptySlideshow(),
		watch_twinkly: null,
		// A browser has no session to read and no daemon to ask.
		machine: {
			desktop: { desktop: null, kind: null },
			openrazer: { state: 'unavailable', reason: 'not running under Tauri' },
		},
		// Nothing to ask in a browser either: no session, so no compositor.
		displays: { state: 'unknown', desktop: null },
		theming: browserTheming(),
		// No input nodes in a browser: the preview hears the page's keys instead.
		input_access: { state: 'unsupported', devices: [] },
		...mockGroups([]),
		...mockStudio(),
		...mockTwinkly([]),
	};
}
