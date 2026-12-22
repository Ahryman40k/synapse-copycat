import {
	type InferOutput,
	integer,
	literal,
	minValue,
	nullable,
	number,
	object,
	pipe,
	string,
	variant,
} from 'valibot';

/**
 * What the `machine` command answers: the desktop the session reports, and
 * whether the OpenRazer daemon is listening. The wire shape of
 * `commands.rs::Machine`, pinned there by a serialisation test.
 *
 * Twinkly is absent on purpose — it is a library built into the application,
 * not a program beside it, so the only thing worth saying about it (how many
 * strips the last sweep found) the interface already holds.
 */
export const DaemonStatus = variant('state', [
	object({
		state: literal('running'),
		version: string(),
		devices: pipe(number(), integer(), minValue(0)),
	}),
	object({ state: literal('unavailable'), reason: string() }),
]);
export type DaemonStatus = InferOutput<typeof DaemonStatus>;

export const Machine = object({
	desktop: object({
		/** `niri`, `GNOME`, `KDE`, `Hyprland`… — null when nothing says. */
		desktop: nullable(string()),
		/** `wayland` or `x11` — null when the session does not say. */
		kind: nullable(string()),
	}),
	openrazer: DaemonStatus,
});
export type Machine = InferOutput<typeof Machine>;
