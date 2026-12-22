import { HexColor } from '@synapse-copycat/ui';
import {
	array,
	type InferOutput,
	literal,
	maxValue,
	minLength,
	minValue,
	nullable,
	number,
	object,
	optional,
	picklist,
	pipe,
	string,
	variant,
} from 'valibot';

/**
 * An ambience: three channels, each fed by its own source.
 *
 * The mirror of `razer::engine::ambience` on the Rust side. Root AGENTS.md §6
 * is the reason it is a schema and not only a type — this crosses the IPC
 * boundary, so the static type is a lie until something has parsed it.
 *
 * The shape is what the backend serialises, and a Rust test fixes that exact
 * string. Each source is an object tagged by `type`, which is why `variant` is
 * the right combinator: it reads the tag first and reports the failure against
 * the one member it was actually trying, rather than a union's wall of every
 * member's complaints.
 */

/** 0 to 1, for the several places that mean a proportion. */
const Unit = pipe(number(), minValue(0), maxValue(1));

// ── colour ───────────────────────────────────────────────────────────────────

/** `HexColor` from `libs/ui`, so the picker, the palette and the wire agree. */
/**
 * Where a palette came from. **Labelling only** — the compositor never reads
 * it, and two palettes differing solely in provenance paint the same pixels.
 *
 * It exists because collapsing three colour sources into one took the label
 * with them. While a single tag decided both what was drawn and what was
 * written, the two could not disagree — and then a wallpaper's palette was
 * announced as "Rainbow", the label having nowhere else to come from.
 */
export const PaletteOrigin = variant('kind', [
	object({ kind: literal('custom') }),
	object({ kind: literal('solid') }),
	object({ kind: literal('rainbow') }),
	object({ kind: literal('wallpaper'), path: string() }),
]);
export type PaletteOrigin = InferOutput<typeof PaletteOrigin>;

/**
 * A handful of colours, spread along the device and blended between.
 *
 * ⚠️ **The only colour source there is.** A fixed colour is a palette of one; a
 * rainbow is a palette of the six corners the hue sweep already interpolated
 * between. Build them with `fixedColour()` and `rainbowColour()`.
 *
 * Parametric, so one palette reads on a 22-column keyboard, a 50-LED string and
 * a single-LED mousemat, none of which knows the others exist — which a
 * pre-computed frame could never do. It wraps: the last colour blends back into
 * the first, so a band travelling round the device meets no seam.
 */
export const ColourSource = object({
	type: literal('palette'),
	colours: pipe(array(HexColor), minLength(1, 'A palette needs a colour')),
	/**
	 * Full turns of the palette per second. 0 holds it still, which is what an
	 * image-derived palette usually wants — the mapping to the picture is the
	 * point, and drifting loses it.
	 */
	turnsPerSecond: number(),
	/**
	 * How many times the palette is laid across the device. 1 spreads it once
	 * end to end; 3 shows it three times; **0 paints every LED the same
	 * colour**. This is the rainbow's old `spread`, generalised — it applied to
	 * a hue sweep alone, so a photograph's colours could never be repeated
	 * across a wide keyboard.
	 */
	repeats: number(),
	/** Absent in groups saved before the collapse, hence the fallback. */
	origin: optional(PaletteOrigin, { kind: 'custom' }),
});
export type ColourSource = InferOutput<typeof ColourSource>;

/** The six corners the hue sweep ramped between, in wheel order. */
export const WHEEL = [
	'#ff0000',
	'#ffff00',
	'#00ff00',
	'#00ffff',
	'#0000ff',
	'#ff00ff',
] as const;

/** One colour everywhere. */
export const fixedColour = (rgb: string): ColourSource => ({
	type: 'palette',
	colours: [rgb],
	turnsPerSecond: 0,
	repeats: 0,
	origin: { kind: 'solid' },
});

/** The hue wheel, `spread` turns of it visible across the device at once. */
export const rainbowColour = (
	turnsPerSecond: number,
	spread: number,
): ColourSource => ({
	type: 'palette',
	colours: [...WHEEL],
	turnsPerSecond,
	repeats: spread,
	origin: { kind: 'rainbow' },
});

// ── motion ───────────────────────────────────────────────────────────────────

export const NoMotion = object({ type: literal('none') });

/**
 * Which way a wave travels, on the device as it is seen: rows top to bottom,
 * columns left to right, so `up` moves from the last row towards the first.
 */
export const Direction = picklist([
	'right',
	'left',
	'up',
	'down',
	'upRight',
	'upLeft',
	'downRight',
	'downLeft',
]);
export type Direction = InferOutput<typeof Direction>;

/**
 * Both figures are fractions of the device, never columns.
 *
 * A group holds whatever the user puts in it, and in columns the same wave
 * crosses a 14-column mouse and a 100-LED strip at visibly different speeds —
 * three waves drifting apart rather than one ambience.
 */
export const Wave = object({
	type: literal('wave'),
	/** Full crossings of the device per second. */
	lapsPerSecond: number(),
	/** Width of the lit band, as a fraction of the device. */
	width: Unit,
	/** Absent from a wave saved before there was a choice: it went right. */
	direction: optional(Direction, 'right'),
});

/** Milliseconds. A Rust `Duration` would arrive as `{ secs, nanos }`. */
export const Pulse = object({
	type: literal('pulse'),
	period: pipe(number(), minValue(1)),
});

/**
 * Stars: LEDs lighting up and fading out at random. Random, and still a pure
 * function of the instant — see `compose.ts`.
 */
export const Starlight = object({
	type: literal('starlight'),
	/** The share of LEDs that are a star in any one cycle. */
	density: Unit,
	/** Milliseconds one star takes to rise and fade. */
	twinkle: pipe(number(), minValue(50)),
});

/**
 * Dark until something is pressed: the reaction channel alone lights it.
 */
export const Reactive = object({ type: literal('reactive') });

export const MotionSource = variant('type', [
	NoMotion,
	Wave,
	Pulse,
	Starlight,
	Reactive,
]);
export type MotionSource = InferOutput<typeof MotionSource>;

// ── brightness ───────────────────────────────────────────────────────────────

export const FixedBrightness = object({
	type: literal('fixed'),
	level: Unit,
});

export const Circadian = object({
	type: literal('circadian'),
	day: Unit,
	night: Unit,
});

export const BrightnessSource = variant('type', [FixedBrightness, Circadian]);
export type BrightnessSource = InferOutput<typeof BrightnessSource>;

// ── reaction ─────────────────────────────────────────────────────────────────

/** The reaction's colour: the ambience's own at that place, or one chosen. */
export const ReactionColour = variant('kind', [
	object({ kind: literal('ambience') }),
	object({ kind: literal('fixed'), rgb: HexColor }),
]);
export type ReactionColour = InferOutput<typeof ReactionColour>;

/**
 * How a press reaches the keys around it. Speeds and widths are in device
 * widths (per second), so a ring is round on a keyboard.
 */
export const Spread = variant('type', [
	object({ type: literal('none') }),
	object({ type: literal('ripple'), speed: number(), width: number() }),
	object({ type: literal('wave'), speed: number(), width: number() }),
	object({ type: literal('flash') }),
]);
export type Spread = InferOutput<typeof Spread>;

/**
 * What a press does, laid over the ambience: the struck key lights and fades
 * over `key` ms; the spread fades over `fade` ms and goes as far as `reach`
 * device widths — `null` is everywhere, the rest of the group included.
 */
export const Reaction = object({
	colour: ReactionColour,
	key: pipe(number(), minValue(0)),
	spread: Spread,
	fade: pipe(number(), minValue(0)),
	reach: nullable(number()),
});
export type Reaction = InferOutput<typeof Reaction>;

// ── the four together ────────────────────────────────────────────────────────

export const Ambience = object({
	colour: ColourSource,
	motion: MotionSource,
	brightness: BrightnessSource,
	/**
	 * Absent, or `null`, when the ambience does not react — every group saved
	 * before there was one, and most literals in this codebase. Rust reads both
	 * as `None`.
	 */
	reaction: optional(nullable(Reaction)),
});
export type Ambience = InferOutput<typeof Ambience>;

/**
 * What "static, one colour" means in this model: no movement, no curve.
 *
 * Mirrors `Ambience::still` so the two sides agree on what a plain colour is,
 * rather than each inventing its own default.
 */
export const still = (rgb: string): Ambience => ({
	colour: fixedColour(rgb),
	motion: { type: 'none' },
	brightness: { type: 'fixed', level: 1 },
});
