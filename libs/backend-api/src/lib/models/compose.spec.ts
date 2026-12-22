import { safeParse } from 'valibot';
import { MotionSource, rainbowColour, still } from './ambience';
import type { Ambience, Direction } from './ambience';
import { at, composeMatrix, composeStrip, hash, hueToRgb } from './compose';

/**
 * The same properties the Rust compositor is tested on.
 *
 * That is what keeps two copies of one calculation honest: not a shared
 * description that each side reads its own way, but the same assertions made
 * twice. `razer::engine::ambience` has these under the same names.
 */

const RED = '#ff0000';
const BLACK = '#000000';

/** One crossing a second, a band covering a fifth of whatever it is on. */
const CROSSING = {
	type: 'wave',
	lapsPerSecond: 1,
	width: 0.2,
	direction: 'right',
} as const;

describe('composeStrip', () => {
	it('paints one colour everywhere when nothing moves', () => {
		const strip = composeStrip(still(RED), 14, at(0));

		expect(strip).toHaveLength(14);
		expect(new Set(strip)).toEqual(new Set([RED]));
	});

	it('does not move when nothing moves', () => {
		// A still ambience costs nothing to hold, on a device or here.
		expect(composeStrip(still(RED), 14, at(0))).toEqual(
			composeStrip(still(RED), 14, at(9.5)),
		);
	});

	it('dims without touching the hue', () => {
		const dim: Ambience = {
			...still(RED),
			brightness: { type: 'fixed', level: 0.5 },
		};

		expect(composeStrip(dim, 1, at(0))[0]).toBe('#800000');
	});

	it('is lowest at midnight and highest at noon', () => {
		const ambience: Ambience = {
			...still('#646464'),
			brightness: { type: 'circadian', day: 1, night: 0.2 },
		};
		const level = (dayFraction: number) =>
			Number.parseInt(
				composeStrip(ambience, 1, { seconds: 0, dayFraction })[0].slice(1, 3),
				16,
			);

		expect(level(0)).toBe(20);
		expect(level(0.5)).toBe(100);
		// And no step between them: dusk sits in the middle, not on one side.
		expect(level(0.75)).toBeGreaterThan(20);
		expect(level(0.75)).toBeLessThan(100);
	});

	it('lights one place and leaves the rest dark', () => {
		const strip = composeStrip({ ...still(RED), motion: CROSSING }, 14, at(0));

		expect(strip[0]).toBe(RED);
		expect(strip[7]).toBe(BLACK);
	});

	it('travels', () => {
		// Half a lap: the head is at the middle and the edge it left is dark.
		const strip = composeStrip(
			{ ...still(RED), motion: CROSSING },
			14,
			at(0.5),
		);

		expect(strip[7]).toBe(RED);
		expect(strip[0]).toBe(BLACK);
	});

	it('wraps without tearing', () => {
		// Just short of a lap: the first column is the head's neighbour going the
		// short way round. Measuring the long way leaves a dark seam once a lap.
		const strip = composeStrip(
			{ ...still(RED), motion: CROSSING },
			14,
			at(0.95),
		);

		expect(strip[0]).not.toBe(BLACK);
	});

	it('breathes between dark and full', () => {
		const ambience: Ambience = {
			...still(RED),
			motion: { type: 'pulse', period: 2000 },
		};
		const red = (seconds: number) =>
			Number.parseInt(
				composeStrip(ambience, 1, at(seconds))[0].slice(1, 3),
				16,
			);

		expect(red(0)).toBe(0);
		expect(red(1)).toBe(255);
		expect(red(2)).toBe(0);
	});

	it('spreads a rainbow across the strip', () => {
		const ambience: Ambience = {
			...still(RED),
			colour: rainbowColour(0, 1),
		};
		const strip = composeStrip(ambience, 14, at(0));

		expect(strip[0]).not.toBe(strip[7]);
	});

	it('composes the three channels rather than letting one win', () => {
		const ambience: Ambience = {
			colour: rainbowColour(0.2, 1),
			motion: {
				type: 'wave',
				lapsPerSecond: 4,
				width: 0.15,
				direction: 'right',
			},
			brightness: { type: 'fixed', level: 0.5 },
		};

		const lit = composeStrip(ambience, 22, at(1)).filter(
			(colour) => colour !== BLACK,
		);

		expect(lit.length).toBeGreaterThan(0);
		expect(lit.length).toBeLessThan(22);
		// Halved by brightness, so nothing reaches full even at the head.
		for (const colour of lit) {
			const channels = [1, 3, 5].map((at) =>
				Number.parseInt(colour.slice(at, at + 2), 16),
			);
			expect(Math.max(...channels)).toBeLessThanOrEqual(128);
		}
	});

	it('still gives a single cell a colour', () => {
		// A Goliathus is one LED. A rainbow has nowhere to spread, and dividing
		// by `columns - 1` must not blow up.
		const ambience: Ambience = {
			...still(RED),
			colour: rainbowColour(1, 1),
		};

		expect(composeStrip(ambience, 1, at(0.25))[0]).not.toBe(BLACK);
	});

	// ── palette ───────────────────────────────────────────────────────────────
	//
	// The same properties `razer::engine::ambience` asserts, under the same
	// names. That is what keeps two copies of one calculation honest.

	const palette = (colours: string[], turnsPerSecond = 0): Ambience => ({
		colour: {
			type: 'palette' as const,
			colours,
			turnsPerSecond,
			repeats: 1,
			origin: { kind: 'custom' as const },
		},
		motion: { type: 'none' },
		brightness: { type: 'fixed', level: 1 },
	});

	const BLUE = '#0000ff';

	it('paints a single palette colour everywhere', () => {
		const strip = composeStrip(palette([RED]), 8, at(0));

		expect(new Set(strip)).toEqual(new Set([RED]));
	});

	it('spreads a palette along the columns', () => {
		const strip = composeStrip(palette([RED, BLUE]), 8, at(0));

		expect(strip[0]).toBe(RED);
		expect(strip[4]).toBe(BLUE);
	});

	it('blends between palette colours', () => {
		const strip = composeStrip(palette([RED, BLUE]), 8, at(0));
		const middle = strip[2];

		const red = Number.parseInt(middle.slice(1, 3), 16);
		const blue = Number.parseInt(middle.slice(5, 7), 16);
		expect(red).toBeGreaterThan(100);
		expect(red).toBeLessThan(160);
		expect(blue).toBeGreaterThan(100);
		expect(blue).toBeLessThan(160);
	});

	it('wraps the palette without a seam', () => {
		// The last column is on its way back to the first colour, not stranded
		// on the last one — otherwise a band travelling round meets a step.
		const last = composeStrip(palette([RED, BLUE]), 8, at(0))[7];

		expect(Number.parseInt(last.slice(1, 3), 16)).toBeGreaterThan(0);
		expect(Number.parseInt(last.slice(5, 7), 16)).toBeGreaterThan(0);
	});

	it('holds a palette still at zero turns', () => {
		expect(composeStrip(palette([RED, BLUE]), 8, at(0))).toEqual(
			composeStrip(palette([RED, BLUE]), 8, at(9.5)),
		);
	});

	it('drifts a palette when asked', () => {
		expect(composeStrip(palette([RED, BLUE], 0.5), 8, at(0))).not.toEqual(
			composeStrip(palette([RED, BLUE], 0.5), 8, at(1)),
		);
	});

	it('still gives a single cell a palette colour', () => {
		// A Goliathus is one LED, and dividing by the column count must not
		// leave it black.
		expect(composeStrip(palette([RED, BLUE]), 1, at(0))[0]).not.toBe(BLACK);
	});

	it('composes a palette with the other channels', () => {
		// The point of the source: it is a colour, so every motion and every
		// brightness still applies to it.
		const ambience: Ambience = {
			colour: {
				type: 'palette',
				colours: [RED, BLUE],
				turnsPerSecond: 0,
				repeats: 1,
				origin: { kind: 'custom' },
			},
			motion: {
				type: 'wave',
				lapsPerSecond: 1,
				width: 0.2,
				direction: 'right',
			},
			brightness: { type: 'fixed', level: 0.5 },
		};

		const lit = composeStrip(ambience, 14, at(0)).filter(
			(colour) => colour !== BLACK,
		);

		expect(lit.length).toBeGreaterThan(0);
		expect(lit.length).toBeLessThan(14);
		for (const colour of lit) {
			const channels = [1, 3, 5].map((offset) =>
				Number.parseInt(colour.slice(offset, offset + 2), 16),
			);
			expect(Math.max(...channels)).toBeLessThanOrEqual(128);
		}
	});

	it('renders a rainbow exactly as the old hue sweep did', () => {
		// ⚠️ The mirror of `a_rainbow_palette_is_the_old_sweep` in Rust, and the
		// justification for there being one colour source instead of three.
		// `hueToRgb` ramped linearly in RGB between the six corners of the
		// wheel; blending between palette entries is the same arithmetic. If
		// this fails, the collapse was not free.
		const columns = 60;
		const strip = composeStrip(
			{
				colour: rainbowColour(0, 1),
				motion: { type: 'none' },
				brightness: { type: 'fixed', level: 1 },
			},
			columns,
			at(0),
		);

		for (let column = 0; column < columns; column++) {
			const sweep = hueToRgb(column / columns);
			const channels = [1, 3, 5].map((offset) =>
				Number.parseInt(strip[column].slice(offset, offset + 2), 16),
			);

			// One unit of rounding: the sweep multiplied a fraction by 255, this
			// interpolates between endpoints already at 255.
			expect(Math.abs(channels[0] - sweep.r)).toBeLessThanOrEqual(1);
			expect(Math.abs(channels[1] - sweep.g)).toBeLessThanOrEqual(1);
			expect(Math.abs(channels[2] - sweep.b)).toBeLessThanOrEqual(1);
		}
	});

	it('paints every LED the same colour when a palette does not repeat', () => {
		// What the rainbow's `spread: 0` meant, now available to any palette.
		const strip = composeStrip(
			{
				colour: {
					type: 'palette',
					colours: [RED, BLUE],
					turnsPerSecond: 0,
					repeats: 0,
					origin: { kind: 'custom' },
				},
				motion: { type: 'none' },
				brightness: { type: 'fixed', level: 1 },
			},
			12,
			at(0),
		);

		expect(new Set(strip).size).toBe(1);
	});
});

describe('composeMatrix', () => {
	const wave = (direction: Direction): Ambience => ({
		...still(RED),
		motion: { type: 'wave', lapsPerSecond: 1, width: 0.2, direction },
	});

	/** The brightest pixels — the middle of the band — as [row, column]. */
	const brightest = (grid: string[][]): [number, number][] => {
		const red = (hex: string) => Number.parseInt(hex.slice(1, 3), 16);
		const peak = Math.max(...grid.flat().map(red));
		return grid.flatMap((row, r) =>
			row.flatMap((hex, c) =>
				peak > 0 && red(hex) === peak ? [[r, c] as [number, number]] : [],
			),
		);
	};

	it('sends a wave where it is pointed', () => {
		const middle = (direction: Direction) =>
			brightest(composeMatrix(wave(direction), 8, 8, at(0.25)));

		expect(middle('right').every(([, c]) => c === 2)).toBe(true);
		expect(middle('left').every(([, c]) => c === 6)).toBe(true);
		expect(middle('down').every(([r]) => r === 2)).toBe(true);
		expect(middle('up').every(([r]) => r === 6)).toBe(true);
		expect(middle('downRight').every(([r, c]) => r + c === 4)).toBe(true);
	});

	it('makes a diagonal horizontal on a strip, and a vertical wave breathe', () => {
		expect(composeStrip(wave('downRight'), 20, at(0.3))).toEqual(
			composeStrip(wave('right'), 20, at(0.3)),
		);
		for (const seconds of [0, 0.1, 0.5]) {
			expect(new Set(composeStrip(wave('up'), 20, at(seconds))).size).toBe(1);
		}
	});

	it('reads a wave saved before directions as going right', () => {
		const parsed = safeParse(MotionSource, {
			type: 'wave',
			lapsPerSecond: 0.5,
			width: 0.2,
		});
		expect(parsed.success && parsed.output).toMatchObject({
			direction: 'right',
		});
	});

	const stars = (density: number): Ambience => ({
		...still(RED),
		motion: { type: 'starlight', density, twinkle: 1000 },
	});

	it('lights some stars and not others, and none at no density', () => {
		const lit = (grid: string[][]) =>
			grid.flat().filter((hex) => hex !== BLACK).length;

		const some = lit(composeMatrix(stars(0.3), 9, 22, at(3.7)));
		expect(some).toBeGreaterThan(10);
		expect(some).toBeLessThan(120);
		expect(lit(composeMatrix(stars(0), 9, 22, at(1.3)))).toBe(0);
	});

	it('draws the same sky whenever it is asked for, and the sky moves', () => {
		const sky = (seconds: number) =>
			composeMatrix(stars(0.4), 9, 22, at(seconds));
		expect(sky(12.34)).toEqual(sky(12.34));
		expect(sky(12.34)).not.toEqual(sky(12.84));
	});

	it('hashes as the Rust side does, bit for bit', () => {
		// The same figures are asserted in `ambience.rs`.
		expect(hash(0)).toBe(0);
		expect(hash(1)).toBe(1_753_845_952);
	});
});
