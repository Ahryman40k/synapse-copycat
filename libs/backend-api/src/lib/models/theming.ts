import {
	array,
	boolean,
	hexColor,
	integer,
	length,
	minValue,
	number,
	pipe,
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
 * What Moodlight does when a strategy is chosen — three modes and only three,
 * so nothing downstream branches on a desktop's name.
 */
export const ThemingRole = variant('mode', [
	/** Someone else turns the wallpaper into colours; Moodlight leaves it to them. */
	object({ mode: literal('delegate'), owner: string() }),
	/** Nobody does; Moodlight runs this tool after each wallpaper. */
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
	dms: nullable(
		object({
			theme: nullable(string()),
			/** Where it writes the colours it derives — what proves it followed. */
			colours: nullable(string()),
			/** The `primary` it last wrote there, `#rrggbb`. */
			primary: nullable(string()),
		}),
	),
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

/**
 * What would prove the chosen owner followed a wallpaper: the files it
 * rewrites, and the setter it sees — a picture set by any other escapes it.
 */
export const ThemingEvidence = object({
	owner: string(),
	through: string(),
	files: array(string()),
});
export type ThemingEvidence = InferOutput<typeof ThemingEvidence>;

const Milliseconds = pipe(number(), integer(), minValue(0));

/**
 * What was seen after the last wallpaper Moodlight set (`observe.rs`) — the
 * belief checked against what happened.
 */
export const ThemingObservation = variant('state', [
	/** The owner rewrote its colours, this long after the wallpaper. */
	object({
		state: literal('followed'),
		owner: string(),
		file: string(),
		afterMs: Milliseconds,
	}),
	/** Set through the owner, and nothing changed within the wait. */
	object({
		state: literal('notFollowed'),
		owner: string(),
		waitedMs: Milliseconds,
	}),
	/** Set by another tool, which the owner does not see. */
	object({
		state: literal('bypassed'),
		owner: string(),
		setter: string(),
		through: string(),
	}),
]);
export type ThemingObservation = InferOutput<typeof ThemingObservation>;

/**
 * The colour the desktop shows, and who chose it — what the interface takes
 * to match it (THM-10). Only its hue and chroma reach the palette; lightness
 * stays on the tone ladder (APP-1). `#rrggbb` is checked here because the
 * palette maths takes no other form.
 */
export const ThemingAccent = object({
	owner: string(),
	colour: pipe(string(), hexColor(), length(7)),
});
export type ThemingAccent = InferOutput<typeof ThemingAccent>;

/** The whole decision — stage 3 — and the proof, once there is one. */
export const ThemingDecision = object({
	context: ThemingContext,
	chosen: ThemingStrategy,
	role: ThemingRole,
	/** Null when the chosen strategy has nothing to watch. */
	evidence: nullable(ThemingEvidence),
	/** Null when the chosen owner's colour cannot be read, or does not follow. */
	accent: nullable(ThemingAccent),
	/** Every strategy, in the order asked. */
	examined: array(ThemingExamined),
	/**
	 * Null until a wallpaper was set since the application started, or when
	 * there is nothing to watch.
	 */
	observed: nullable(ThemingObservation),
});
export type ThemingDecision = InferOutput<typeof ThemingDecision>;
