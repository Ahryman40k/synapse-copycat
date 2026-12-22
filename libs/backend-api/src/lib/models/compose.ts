import type {
	Ambience,
	BrightnessSource,
	ColourSource,
	Direction,
	MotionSource,
	Reaction,
} from './ambience';

/**
 * An ambience, rendered to colours, here rather than on a device.
 *
 * ⚠️ **This is the Rust compositor written twice.** `razer::engine::ambience`
 * is the one that reaches hardware; this one draws the preview. Sending frames
 * across the IPC thirty times a second to fill a strip of coloured boxes would
 * be absurd, and a preview that needs a running daemon is no use to the
 * first-run wizard, which has to show an ambience before anything is set up.
 *
 * The duplication is kept honest by testing the same properties on both sides —
 * a still ambience is uniform, a wave wraps without a seam, circadian bottoms
 * at midnight, the three channels compose — rather than by hoping two readings
 * of the same description agree.
 *
 * Everything here is pure: time arrives as a parameter, so a test can ask for
 * any instant and a story can freeze one.
 */

/** Where in the day, as 0 at midnight and 0.5 at noon. */
export type Tick = { seconds: number; dayFraction: number };

/** Noon, so a preview is not dimmed by circadian unless asked. */
export const at = (seconds: number): Tick => ({ seconds, dayFraction: 0.5 });

type Rgb = { r: number; g: number; b: number };

const clampUnit = (value: number) => Math.min(1, Math.max(0, value));

const toHex = ({ r, g, b }: Rgb): string =>
	`#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;

const fromHex = (hex: string): Rgb => ({
	r: Number.parseInt(hex.slice(1, 3), 16),
	g: Number.parseInt(hex.slice(3, 5), 16),
	b: Number.parseInt(hex.slice(5, 7), 16),
});

const scaled = ({ r, g, b }: Rgb, factor: number): Rgb => {
	const by = clampUnit(factor);
	return {
		r: Math.round(r * by),
		g: Math.round(g * by),
		b: Math.round(b * by),
	};
};

/**
 * A hue on the wheel, fully saturated. `turn` is 0..1.
 *
 * ⚠️ **No longer used to draw anything.** The rainbow is a palette of the six
 * corners this function ramps between, so `paletteAt` reproduces it exactly.
 * Exported only so the spec can prove that, the same way the Rust side does.
 *
 * Not the OKLCH machinery `libs/ui` uses for the interface: that exists to keep
 * text readable against a background, which is not a problem LEDs have.
 */
export function hueToRgb(turn: number): Rgb {
	const sector = (((turn % 1) + 1) % 1) * 6;
	const rising = Math.floor((sector % 1) * 255);
	const falling = 255 - rising;

	switch (Math.floor(sector) % 6) {
		case 0:
			return { r: 255, g: rising, b: 0 };
		case 1:
			return { r: falling, g: 255, b: 0 };
		case 2:
			return { r: 0, g: 255, b: rising };
		case 3:
			return { r: 0, g: falling, b: 255 };
		case 4:
			return { r: rising, g: 0, b: 255 };
		default:
			return { r: 255, g: 0, b: falling };
	}
}

function colourAt(
	source: ColourSource,
	column: number,
	columns: number,
	tick: Tick,
): Rgb {
	return paletteAt(
		source.colours,
		source.turnsPerSecond,
		source.repeats,
		column,
		columns,
		tick,
	);
}

/**
 * Where a column lands in a palette that wraps.
 *
 * Divided by the column count and not by one less — the same reason the wave
 * is. Positions then sit at 0, 1/n … (n-1)/n, so the step from the last column
 * back to the first is like every other and the blend does not hesitate once a
 * lap.
 *
 * ⚠️ The blend is linear in sRGB, like the Rust one. Between two nearby hues —
 * which is what an image gives — that is indistinguishable from anything
 * better; between two opposite ones it passes through grey.
 */
function paletteAt(
	colours: string[],
	turnsPerSecond: number,
	repeats: number,
	column: number,
	columns: number,
	tick: Tick,
): Rgb {
	if (colours.length === 0) return { r: 0, g: 0, b: 0 };
	if (colours.length === 1) return fromHex(colours[0]);

	const across = column / Math.max(1, columns);
	const drift = tick.seconds * turnsPerSecond;
	// `repeats` of 0 collapses the spatial term, so every LED shows the same
	// colour and only time moves it — a fixed colour, and equally a hue that
	// cycles without travelling.
	const position =
		((((across * repeats + drift) % 1) + 1) % 1) * colours.length;

	const first = Math.floor(position) % colours.length;
	const second = (first + 1) % colours.length;
	return blend(
		fromHex(colours[first]),
		fromHex(colours[second]),
		position - Math.floor(position),
	);
}

/** Straight-line mix of two colours, `amount` from the first to the second. */
function blend(from: Rgb, to: Rgb, amount: number): Rgb {
	const by = clampUnit(amount);
	const mix = (a: number, b: number) => Math.round(a + (b - a) * by);
	return { r: mix(from.r, to.r), g: mix(from.g, to.g), b: mix(from.b, to.b) };
}

/** The step across the columns and down the rows, each -1, 0 or 1. */
const VECTORS: Record<Direction, [number, number]> = {
	right: [1, 0],
	left: [-1, 0],
	up: [0, -1],
	down: [0, 1],
	upRight: [1, -1],
	upLeft: [-1, -1],
	downRight: [1, 1],
	downLeft: [-1, 1],
};

/**
 * Where a pixel sits along a direction, 0..1, wrapping. The twin of `along` in
 * Rust: each axis divided by its count, and an axis the device lacks dropped —
 * on a one-row strip a diagonal is horizontal and up or down has nothing to
 * travel along, so the strip lights as one as the band passes.
 */
function along(
	direction: Direction,
	row: number,
	column: number,
	rows: number,
	columns: number,
): number {
	let [across, down] = VECTORS[direction];
	if (columns <= 1) across = 0;
	if (rows <= 1) down = 0;
	const steps = Math.abs(across) + Math.abs(down);
	if (steps === 0) return 0;
	const x = column / Math.max(1, columns);
	const y = row / Math.max(1, rows);
	return ((((across * x + down * y) / steps) % 1) + 1) % 1;
}

/**
 * A 32-bit integer hash (Chris Wellons' `lowbias32`), the same as the Rust
 * one bit for bit — `Math.imul` and `>>> 0` keep it in unsigned 32 bits — so
 * the preview's stars land where the device's do.
 */
export function hash(value: number): number {
	let x = value >>> 0;
	x ^= x >>> 16;
	x = Math.imul(x, 0x7feb352d) >>> 0;
	x ^= x >>> 15;
	x = Math.imul(x, 0x846ca68b) >>> 0;
	x ^= x >>> 16;
	return x >>> 0;
}

const unit = (x: number) => x / 4_294_967_296;

function motionAt(
	source: MotionSource,
	row: number,
	column: number,
	rows: number,
	columns: number,
	tick: Tick,
): number {
	switch (source.type) {
		case 'none':
			return 1;

		case 'reactive':
			return 0;

		case 'wave': {
			const position = along(source.direction, row, column, rows, columns);
			const head = (((tick.seconds * source.lapsPerSecond) % 1) + 1) % 1;
			const raw = Math.abs(position - head);
			// The short way round, so the band does not tear as it wraps.
			const distance = Math.min(raw, 1 - raw);
			return clampUnit(1 - distance / Math.max(source.width, Number.EPSILON));
		}

		case 'pulse': {
			const period = Math.max(source.period, 1) / 1000;
			// Cosine rather than a triangle: a breath has no corners.
			return (1 - Math.cos((tick.seconds / period) * Math.PI * 2)) / 2;
		}

		case 'starlight': {
			// No state: each LED's fate in each of its cycles is a hash of where
			// it is and which cycle it is in, and its clock is offset by another
			// so the sky does not blink in unison.
			const led = ((row << 8) | column) >>> 0;
			const offset = unit(hash((led ^ 0x9e3779b9) >>> 0));
			const cycles =
				tick.seconds / Math.max(source.twinkle / 1000, 0.05) + offset;
			const cycle = Math.floor(cycles);
			const fate = unit(
				hash((Math.imul(led, 0x00010001) ^ (cycle >>> 0)) >>> 0),
			);
			if (fate >= source.density) return 0;
			return Math.sin((cycles - cycle) * Math.PI);
		}
	}
}

function brightnessAt(source: BrightnessSource, tick: Tick): number {
	if (source.type === 'fixed') return clampUnit(source.level);

	// Peaks at noon, bottoms at midnight.
	const noon = (1 - Math.cos(tick.dayFraction * Math.PI * 2)) / 2;
	return clampUnit(source.night + (source.day - source.night) * noon);
}

/**
 * Where a press landed, as seen from the device being drawn: on a key of it,
 * on it without a position (a mouse button), or elsewhere in its group.
 */
export type Struck =
	| { kind: 'key'; row: number; column: number }
	| { kind: 'whole' }
	| { kind: 'elsewhere' };

/** One press, and how long ago it was, in seconds. */
export type Press = { struck: Struck; age: number };

/** 1 when it has just happened, 0 once `overMs` has passed, straight between. */
const fading = (age: number, overMs: number) =>
	clampUnit(1 - age / Math.max(overMs / 1000, Number.EPSILON));

/** How long a press matters for, in seconds. */
export const lasts = (reaction: Reaction): number =>
	Math.max(reaction.key, reaction.fade) / 1000 + 0.05;

/** The twin of `Reaction::one` in Rust — see `reaction.rs` for the reasoning. */
function reactionTo(
	reaction: Reaction,
	row: number,
	column: number,
	columns: number,
	press: Press,
): number {
	const key = fading(press.age, reaction.key);
	const spread = fading(press.age, reaction.fade);
	const { struck } = press;

	if (struck.kind === 'whole') return Math.max(key, spread);
	if (struck.kind === 'elsewhere') {
		return reaction.reach === null && reaction.spread.type !== 'none'
			? spread
			: 0;
	}
	if (row === struck.row && column === struck.column) {
		return Math.max(key, spread);
	}

	const width = Math.max(1, columns);
	const across = (column - struck.column) / width;
	const down = (row - struck.row) / width;
	const distance =
		reaction.spread.type === 'wave'
			? Math.abs(across)
			: Math.sqrt(across * across + down * down);
	if (reaction.reach !== null && distance > reaction.reach) return 0;

	const shape = (() => {
		switch (reaction.spread.type) {
			case 'none':
				return 0;
			case 'ripple':
			case 'wave': {
				const front = press.age * reaction.spread.speed;
				return clampUnit(
					1 -
						Math.abs(distance - front) /
							Math.max(reaction.spread.width, Number.EPSILON),
				);
			}
			case 'flash':
				return reaction.reach === null
					? 1
					: clampUnit(1 - distance / Math.max(reaction.reach, Number.EPSILON));
		}
	})();
	return shape * spread;
}

const lighter = (a: Rgb, b: Rgb): Rgb => ({
	r: Math.max(a.r, b.r),
	g: Math.max(a.g, b.g),
	b: Math.max(a.b, b.b),
});

/**
 * The ambience over a grid, as `#rrggbb` per pixel, row by row.
 *
 * Colour varies along the columns only; motion per pixel, since a wave can go
 * up or across and stars land anywhere.
 */
export function composeMatrix(
	ambience: Ambience,
	rows: number,
	columns: number,
	tick: Tick,
	presses: readonly Press[] = [],
): string[][] {
	const level = brightnessAt(ambience.brightness, tick);
	const hues = Array.from({ length: columns }, (_, column) =>
		colourAt(ambience.colour, column, columns, tick),
	);

	const reaction = ambience.reaction;

	return Array.from({ length: rows }, (_, row) =>
		hues.map((hue, column) => {
			let pixel = scaled(
				hue,
				motionAt(ambience.motion, row, column, rows, columns, tick) * level,
			);
			// Over the ambience, at the brighter of the two in each channel.
			if (reaction && presses.length > 0) {
				const strength = presses.reduce(
					(most, press) =>
						Math.max(most, reactionTo(reaction, row, column, columns, press)),
					0,
				);
				if (strength > 0) {
					const tint =
						reaction.colour.kind === 'fixed'
							? fromHex(reaction.colour.rgb)
							: hue;
					pixel = lighter(pixel, scaled(tint, strength * level));
				}
			}
			return toHex(pixel);
		}),
	);
}

/**
 * One row of the ambience, as `#rrggbb` per column — a one-row device, which
 * is what a strip is: a vertical wave breathes on it rather than travels.
 */
export function composeStrip(
	ambience: Ambience,
	columns: number,
	tick: Tick,
): string[] {
	return composeMatrix(ambience, 1, columns, tick)[0] ?? [];
}
