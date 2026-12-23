import {
	array,
	boolean,
	type InferOutput,
	literal,
	maxValue,
	minValue,
	nullable,
	number,
	object,
	optional,
	picklist,
	pipe,
	record,
	string,
	tuple,
	variant,
} from 'valibot';
import { Ambience } from './ambience';
import { composeMatrix, type Press, type Tick } from './compose';

/**
 * Compositions: layers of effects, each over the LEDs it was given.
 *
 * The mirror of `razer::engine::composition`. An **effect** is an ambience; a
 * **layer** stacks effects over a selection kept per device shape; a
 * **composition** stacks layers, bottom to top. A group's plain ambience is a
 * composition of one layer and one effect covering everything — `single()`.
 *
 * ⚠️ **The Rust compositor written twice**, like `compose.ts`: the preview is
 * drawn here, and `composition.spec.ts` asserts what the Rust tests assert.
 */

const Unit = pipe(number(), minValue(0), maxValue(1));

/** How a layer — or an effect inside one — lands on what is beneath it. */
export const Blend = picklist(['over', 'lighter', 'add', 'multiply']);
export type Blend = InferOutput<typeof Blend>;

/** What a layer covers on one shape of device. Cells are `[row, column]`. */
export const Cover = variant('kind', [
	object({ kind: literal('all') }),
	object({ kind: literal('none') }),
	object({
		kind: literal('cells'),
		cells: array(tuple([number(), number()])),
	}),
]);
export type Cover = InferOutput<typeof Cover>;

/** Which LEDs a layer lands on, per device shape (`"6x22"`). */
export const Selection = object({
	shapes: optional(record(string(), Cover), {}),
	/** For a shape not listed: the whole device, or nothing of it. */
	otherwise: boolean(),
});
export type Selection = InferOutput<typeof Selection>;

export const Effect = object({
	ambience: Ambience,
	blend: optional(Blend, 'over'),
	/**
	 * One cycle every this many beats of the composition's tempo. The studio
	 * writes the speeds from it; the engine never reads it.
	 */
	beats: optional(nullable(number())),
});
export type Effect = InferOutput<typeof Effect>;

export const Layer = object({
	name: string(),
	visible: boolean(),
	blend: optional(Blend, 'over'),
	opacity: Unit,
	selection: Selection,
	effects: array(Effect),
});
export type Layer = InferOutput<typeof Layer>;

export const Composition = object({
	name: string(),
	layers: array(Layer),
	/** Beats per minute, when the effects keep time together. */
	tempo: optional(nullable(pipe(number(), minValue(1)))),
});
export type Composition = InferOutput<typeof Composition>;

/** Every LED of every device. */
export const everything = (): Selection => ({ shapes: {}, otherwise: true });

/** The key a shape is stored under. */
export const shapeOf = (rows: number, columns: number): string =>
	`${rows}x${columns}`;

export const effectOf = (ambience: Ambience): Effect => ({
	ambience,
	blend: 'over',
	beats: null,
});

/** A plain ambience as a composition: one layer, one effect, everywhere. */
export const single = (ambience: Ambience, name = ''): Composition => ({
	name,
	layers: [
		{
			name: 'Ambience',
			visible: true,
			blend: 'over',
			opacity: 1,
			selection: everything(),
			effects: [effectOf(ambience)],
		},
	],
	tempo: null,
});

/** The first effect of the lowest visible layer — see `Composition::lead`. */
export const leadOf = (composition: Composition): Ambience | undefined =>
	composition.layers
		.filter((layer) => layer.visible)
		.flatMap((l) => l.effects)[0]?.ambience;

/**
 * What a selection covers on a device of this shape, row by row. `null` when
 * it covers nothing.
 */
export function maskOf(
	selection: Selection,
	rows: number,
	columns: number,
): boolean[] | null {
	const count = rows * columns;
	const cover = selection.shapes?.[shapeOf(rows, columns)];
	let mask: boolean[];
	if (!cover) {
		if (!selection.otherwise) return null;
		mask = Array(count).fill(true);
	} else if (cover.kind === 'all') {
		mask = Array(count).fill(true);
	} else if (cover.kind === 'none') {
		return null;
	} else {
		mask = Array(count).fill(false);
		for (const [row, column] of cover.cells) {
			if (row >= 0 && row < rows && column >= 0 && column < columns) {
				mask[row * columns + column] = true;
			}
		}
	}
	return mask.includes(true) ? mask : null;
}

type Rgb = [number, number, number];

const parse = (hex: string): Rgb => [
	Number.parseInt(hex.slice(1, 3), 16),
	Number.parseInt(hex.slice(3, 5), 16),
	Number.parseInt(hex.slice(5, 7), 16),
];

const hex = (rgb: Rgb): string =>
	`#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`;

/** The twin of `Blend::apply`. */
export function blend(mode: Blend, beneath: string, above: string): string {
	if (mode === 'over') return above;
	const a = parse(beneath);
	const b = parse(above);
	const each = (f: (x: number, y: number) => number): string =>
		hex([f(a[0], b[0]), f(a[1], b[1]), f(a[2], b[2])]);
	switch (mode) {
		case 'lighter':
			return each(Math.max);
		case 'add':
			return each((x, y) => Math.min(255, x + y));
		case 'multiply':
			return each((x, y) => Math.floor((x * y + 127) / 255));
	}
}

const mix = (from: string, to: string, amount: number): string => {
	const a = parse(from);
	const b = parse(to);
	return hex(
		a.map((c, i) =>
			Math.min(255, Math.max(0, Math.round(c + ((b[i] ?? 0) - c) * amount))),
		) as Rgb,
	);
};

const BLACK = '#000000';

/**
 * The composition over a grid, as `#rrggbb` per pixel, row by row: layers
 * bottom to top, each blended over what is beneath within its selection, at
 * its opacity. The twin of `Composition::compose_with`.
 */
export function composeLayers(
	composition: Composition,
	rows: number,
	columns: number,
	tick: Tick,
	presses: readonly Press[] = [],
): string[][] {
	// The common case — a plain ambience — drawn without blending a pixel:
	// every group card runs this sixty times a second.
	const [only, ...rest] = composition.layers;
	if (
		only &&
		rest.length === 0 &&
		only.visible &&
		only.opacity >= 1 &&
		only.effects.length === 1 &&
		only.effects[0]?.blend !== 'multiply' &&
		maskOf(only.selection, rows, columns)?.every(Boolean)
	) {
		const [effect] = only.effects;
		if (
			effect &&
			(only.blend === 'over' ||
				only.blend === 'lighter' ||
				only.blend === 'add')
		) {
			return composeMatrix(effect.ambience, rows, columns, tick, presses);
		}
	}

	const frame = Array.from({ length: rows }, () => Array(columns).fill(BLACK));
	for (const layer of composition.layers) {
		if (!layer.visible || layer.effects.length === 0 || layer.opacity <= 0) {
			continue;
		}
		const mask = maskOf(layer.selection, rows, columns);
		if (!mask) continue;

		let drawn: string[][] = Array.from({ length: rows }, () =>
			Array(columns).fill(BLACK),
		);
		for (const effect of layer.effects) {
			const above = composeMatrix(
				effect.ambience,
				rows,
				columns,
				tick,
				presses,
			);
			drawn = drawn.map((row, r) =>
				row.map((pixel, c) =>
					blend(effect.blend, pixel, above[r]?.[c] ?? BLACK),
				),
			);
		}

		const opacity = Math.min(1, Math.max(0, layer.opacity));
		for (let r = 0; r < rows; r++) {
			for (let c = 0; c < columns; c++) {
				if (!mask[r * columns + c]) continue;
				const beneath = frame[r][c];
				const blended = blend(layer.blend, beneath, drawn[r]?.[c] ?? BLACK);
				frame[r][c] = mix(beneath, blended, opacity);
			}
		}
	}
	return frame;
}

/** Whether anything visible in it answers presses. */
export const reacts = (composition: Composition): boolean =>
	composition.layers.some(
		(layer) =>
			layer.visible &&
			layer.effects.some((effect) => !!effect.ambience.reaction),
	);
