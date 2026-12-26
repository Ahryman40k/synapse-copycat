/**
 * The home page's own small version of the idea: a colour, a motion and a
 * brightness, asked for one point of the desk at one instant. It is a drawing
 * — the application's engine is `razer::engine` in the Rust backend.
 */
export type Rgb = readonly [number, number, number];
export type Motion = 'still' | 'wave' | 'pulse';

export interface Colours {
	readonly name: string;
	/** Read as a loop, so a wave travelling round meets no seam. */
	readonly stops: readonly Rgb[];
	/** What the page takes from it. */
	readonly accent: string;
	readonly wall: string;
}

export const COLOURS: readonly Colours[] = [
	{
		name: 'Sunset',
		stops: [
			[255, 94, 77],
			[255, 158, 68],
			[255, 205, 110],
			[232, 88, 140],
		],
		accent: '#ffa45c',
		wall: '#331b2e',
	},
	{
		name: 'Lagoon',
		stops: [
			[38, 208, 190],
			[70, 160, 255],
			[120, 235, 200],
			[30, 120, 210],
		],
		accent: '#5fdccb',
		wall: '#0e2d3a',
	},
	{
		name: 'Candle',
		stops: [
			[255, 176, 84],
			[255, 138, 48],
			[255, 208, 140],
		],
		accent: '#ffc27a',
		wall: '#3a2216',
	},
	{
		name: 'Blossom',
		stops: [
			[255, 138, 170],
			[255, 196, 208],
			[190, 226, 150],
			[255, 112, 146],
		],
		accent: '#ff9fb8',
		wall: '#3d1a2a',
	},
];

export function level(motion: Motion, seconds: number): number {
	return motion === 'pulse'
		? 0.625 + 0.375 * Math.cos((seconds / 4) * 2 * Math.PI)
		: 1;
}

/** `across` runs 0 → 1 from the left edge of the desk to the right one. */
export function paint(
	colours: Colours,
	motion: Motion,
	across: number,
	seconds: number,
): Rgb {
	const { stops } = colours;
	const drift = motion === 'wave' ? seconds / 9 : 0;
	const place = ((((across - drift) % 1) + 1) % 1) * stops.length;
	const index = Math.floor(place) % stops.length;
	const from = stops[index];
	const to = stops[(index + 1) % stops.length];
	const mix = place - Math.floor(place);
	return [0, 1, 2].map((c) => from[c] + (to[c] - from[c]) * mix) as never;
}

/** All a single light can show of a picture. */
export function average(colours: Colours): Rgb {
	const { stops } = colours;
	return [0, 1, 2].map(
		(c) => stops.reduce((sum, stop) => sum + stop[c], 0) / stops.length,
	) as never;
}

export function css(colour: Rgb, brightness = 1): string {
	return `rgb(${colour.map((c) => Math.round(c * brightness)).join(' ')})`;
}
