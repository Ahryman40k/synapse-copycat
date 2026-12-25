import {
	array,
	boolean,
	type InferOutput,
	literal,
	nullable,
	object,
	picklist,
	string,
	variant,
} from 'valibot';

/**
 * Who makes the desktop's colours follow the wallpaper — the `theming`
 * command's answer, the wire shape of `libs/theming`'s `Decision`, pinned
 * there by `the_wire_shape_the_interface_validates`.
 *
 * The decision is made in Rust, in three stages: the **context** (what the
 * machine runs), every **strategy**'s verdict on it, and the **order** that
 * picks the first claim. This mirrors all three, so the interface shows the
 * reasoning and not only its outcome.
 */

/** The strategies, in the order the algorithm asks them (`decide.rs`). */
export const THEMING_STRATEGIES = [
	'dmsDynamic',
	'dmsFixed',
	'kdeWallpaperAccent',
	'kdeFixedAccent',
	'gnomeAccent',
	'matugen',
	'unassisted',
] as const;
export const ThemingStrategy = picklist(THEMING_STRATEGIES);
export type ThemingStrategy = InferOutput<typeof ThemingStrategy>;

/**
 * What Synapse does when a strategy is chosen — three modes and only three,
 * so nothing downstream branches on a desktop's name.
 */
export const ThemingRole = variant('mode', [
	/** Someone else turns the wallpaper into colours; Synapse leaves it to them. */
	object({ mode: literal('delegate'), owner: string() }),
	/** Nobody does; Synapse runs this tool after each wallpaper. */
	object({ mode: literal('drive'), tool: string() }),
	/** Nothing can follow as things stand; what to change. */
	object({ mode: literal('advise'), advice: string() }),
]);
export type ThemingRole = InferOutput<typeof ThemingRole>;

/** What was true of the machine — stage 1. */
export const ThemingContext = object({
	os: nullable(object({ id: string(), name: string() })),
	session: object({ desktop: nullable(string()), kind: nullable(string()) }),
	/** Null when DankMaterialShell does not run. */
	dms: nullable(object({ theme: nullable(string()) })),
	kdeAccentFromWallpaper: nullable(boolean()),
	gsettings: boolean(),
	/** Null when matugen is not installed. */
	matugen: nullable(object({ configured: boolean() })),
});
export type ThemingContext = InferOutput<typeof ThemingContext>;

/** One strategy's verdict — stage 2. */
export const ThemingExamined = object({
	strategy: ThemingStrategy,
	label: string(),
	verdict: picklist(['claims', 'passes']),
	reason: string(),
});
export type ThemingExamined = InferOutput<typeof ThemingExamined>;

/** The whole decision — stage 3. */
export const ThemingDecision = object({
	context: ThemingContext,
	chosen: ThemingStrategy,
	role: ThemingRole,
	/** Every strategy, in the order asked. */
	examined: array(ThemingExamined),
});
export type ThemingDecision = InferOutput<typeof ThemingDecision>;
