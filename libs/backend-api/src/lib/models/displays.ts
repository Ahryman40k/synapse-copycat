import {
	array as Array_,
	boolean,
	type InferOutput,
	integer,
	literal,
	minValue,
	nullable,
	number,
	object,
	picklist,
	pipe,
	string,
	variant,
} from 'valibot';

/**
 * The compositors the backend can ask for their displays — what the settings
 * offer as a choice, and what `displays` answers with.
 * The mirror of `wallpaper::Compositor::name`.
 */
export const COMPOSITORS = ['niri', 'hyprland', 'sway', 'kde', 'x11'] as const;
export const Compositor = picklist(COMPOSITORS);
export type Compositor = InferOutput<typeof Compositor>;

/** In words, for a control. */
export const COMPOSITOR_LABELS: Record<Compositor, string> = {
	niri: 'niri',
	hyprland: 'Hyprland',
	sway: 'sway',
	kde: 'KDE Plasma',
	x11: 'X11 (xrandr)',
};

/** What an enabled output is showing. */
export const DisplayMode = object({
	width: pipe(number(), integer(), minValue(1)),
	height: pipe(number(), integer(), minValue(1)),
	/** In hertz; null when the compositor does not say. */
	refresh: nullable(number()),
	scale: nullable(number()),
});
export type DisplayMode = InferOutput<typeof DisplayMode>;

/** One output, on or off. The wire shape of `wallpaper::Display`. */
export const Display = object({
	/** The connector: `HDMI-A-2`, `eDP-1`. */
	name: string(),
	model: nullable(string()),
	enabled: boolean(),
	/** Null for an output that is off. */
	mode: nullable(DisplayMode),
});
export type Display = InferOutput<typeof Display>;

/**
 * What the `displays` command answers — `commands.rs::Displays`, pinned there
 * by a serialisation test. `chosen` says whether the compositor was picked in
 * the settings rather than detected from the session.
 */
export const Displays = variant('state', [
	object({
		state: literal('listed'),
		compositor: Compositor,
		chosen: boolean(),
		displays: Array_(Display),
	}),
	object({ state: literal('unknown'), desktop: nullable(string()) }),
	object({
		state: literal('failed'),
		compositor: Compositor,
		chosen: boolean(),
		reason: string(),
	}),
]);
export type Displays = InferOutput<typeof Displays>;
