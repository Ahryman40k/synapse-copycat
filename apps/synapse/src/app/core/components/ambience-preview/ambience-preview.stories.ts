import { componentWrapperDecorator } from '@storybook/angular';
import type { Meta, StoryObj } from '@storybook/angular';
import {
	rainbowColour,
	type Ambience,
	still,
} from '@synapse-copycat/backend-api';
import { expect, userEvent, waitFor } from 'storybook/test';
import { AmbiencePreview } from './ambience-preview';

const meta: Meta<AmbiencePreview> = {
	// No .mdx beside this one, so Storybook generates the docs page.
	tags: ['autodocs'],
	component: AmbiencePreview,
	title: 'Synapse application / Components / ambience preview',
	decorators: [
		componentWrapperDecorator(
			(story) => `<div style="padding:1rem; max-width:28rem">${story}</div>`,
		),
	],
	args: {
		// Frozen by default. An animation that never stops makes every visual
		// diff a false positive, and a still frame shows the colours anyway —
		// `Running` is the one story that moves.
		frozenAt: 0,
		columns: 24,
	},
};

export default meta;
type Story = StoryObj<AmbiencePreview>;

const cells = (root: HTMLElement) =>
	[...root.querySelectorAll('.ambience-preview__cell')] as HTMLElement[];

export const Still: Story = {
	name: 'One colour',
	args: { ambience: still('#00ff00') },
	play: async ({ canvasElement }) => {
		const painted = cells(canvasElement);

		await expect(painted).toHaveLength(24);
		const colours = new Set(painted.map((cell) => cell.style.backgroundColor));
		await expect(colours.size).toBe(1);
	},
};

const wave: Ambience = {
	...still('#ff2200'),
	motion: { type: 'wave', lapsPerSecond: 0.5, width: 0.2, direction: 'right' },
};

export const Wave: Story = {
	name: 'A band travelling',
	args: { ambience: wave },
	play: async ({ canvasElement }) => {
		const colours = cells(canvasElement).map(
			(cell) => cell.style.backgroundColor,
		);

		// A band, so some of it is lit and some is not. All lit or all dark
		// would both mean the motion never reached the strip.
		const dark = colours.filter((colour) => colour === 'rgb(0, 0, 0)');
		await expect(dark.length).toBeGreaterThan(0);
		await expect(dark.length).toBeLessThan(colours.length);
	},
};

export const Rainbow: Story = {
	name: 'The whole wheel',
	args: {
		ambience: {
			...still('#000000'),
			colour: rainbowColour(0.1, 1),
		},
	},
	play: async ({ canvasElement }) => {
		const colours = new Set(
			cells(canvasElement).map((cell) => cell.style.backgroundColor),
		);

		// Spread across the strip, so nearly every cell is its own hue.
		await expect(colours.size).toBeGreaterThan(15);
	},
};

/**
 * All three at once, which is the point of the model: hue from one source,
 * movement from another, level from a third.
 */
export const Composed: Story = {
	name: 'Three sources at once',
	args: {
		ambience: {
			colour: rainbowColour(0.2, 1),
			motion: {
				type: 'wave',
				lapsPerSecond: 0.5,
				width: 0.25,
				direction: 'right',
			},
			brightness: { type: 'fixed', level: 0.6 },
		},
		frozenAt: 1.2,
	},
};

/**
 * The only story that moves.
 *
 * ⚠️ It stops on its own where the reader asked for less motion:
 * `prefers-reduced-motion` leaves the first frame up rather than animating,
 * which still shows the colours.
 */
export const Running: Story = {
	name: 'Animating',
	args: { ambience: wave, frozenAt: undefined },
	play: async ({ canvasElement }) => {
		const first = cells(canvasElement).map((c) => c.style.backgroundColor);
		await new Promise((resolve) => setTimeout(resolve, 400));
		const later = cells(canvasElement).map((c) => c.style.backgroundColor);

		// Under reduced motion the strip is meant to hold still, so this cannot
		// assert that it moved — only that it is still a strip and never went
		// blank, which is what a broken loop would leave behind.
		await expect(later).toHaveLength(first.length);
		await expect(later.some((colour) => colour !== 'rgb(0, 0, 0)')).toBe(true);
	},
};

export const Narrow: Story = {
	name: 'One cell',
	args: { ambience: still('#3355ff'), columns: 1 },
	play: async ({ canvasElement }) => {
		// A Goliathus is one LED. The preview has to survive the same case the
		// compositor does, rather than dividing by zero on the way.
		await expect(cells(canvasElement)).toHaveLength(1);
	},
};

/** A grid, so a wave can be seen going somewhere other than across. */
export const DiagonalWave: Story = {
	name: 'A wave going down and right, on a grid',
	args: {
		ambience: {
			...still('#ff2200'),
			motion: {
				type: 'wave',
				lapsPerSecond: 0.5,
				width: 0.15,
				direction: 'downRight',
			},
		},
		rows: 6,
		columns: 22,
		frozenAt: 0.5,
	},
	play: async ({ canvasElement }) => {
		await expect(cells(canvasElement)).toHaveLength(6 * 22);
	},
};

/** Stars scattered over a grid — the same sky the device draws. */
export const Starlight: Story = {
	name: 'Starlight, on a grid',
	args: {
		ambience: {
			...still('#9fd3ff'),
			motion: { type: 'starlight', density: 0.35, twinkle: 1500 },
		},
		rows: 6,
		columns: 22,
		frozenAt: 2.3,
	},
	play: async ({ canvasElement }) => {
		const dark = cells(canvasElement).filter(
			(cell) => cell.style.backgroundColor === 'rgb(0, 0, 0)',
		);
		await expect(dark.length).toBeGreaterThan(0);
		await expect(dark.length).toBeLessThan(6 * 22);
	},
};

const reactive: Ambience = {
	...still('#ff2200'),
	motion: { type: 'reactive' },
	reaction: {
		colour: { kind: 'fixed', rgb: '#ffffff' },
		key: 1000,
		spread: { type: 'none' },
		fade: 1000,
		reach: null,
	},
};

/**
 * Dark until a key is pressed — the browser's keys stand in for the
 * keyboard's, so a reaction can be tried with nothing plugged in. Frozen, so
 * the press stays as bright as the moment it landed.
 */
export const Reactive: Story = {
	name: 'Reacting to the keys, on a keyboard',
	args: { ambience: reactive, rows: 6, columns: 22, frozenAt: 1 },
	play: async ({ canvasElement }) => {
		const all = () => cells(canvasElement);
		await expect(
			all().every((cell) => cell.style.backgroundColor === 'rgb(0, 0, 0)'),
		).toBe(true);

		window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA' }));

		// A sits on row 3, column 2.
		await waitFor(() =>
			expect(all()[3 * 22 + 2].style.backgroundColor).toBe(
				'rgb(255, 255, 255)',
			),
		);
		await expect(all()[3 * 22 + 3].style.backgroundColor).toBe('rgb(0, 0, 0)');
	},
};

/** On a strip — a mouse, a mat — a press lights the whole of it. */
export const ReactiveStrip: Story = {
	name: 'Reacting to a click, on a strip',
	args: { ambience: reactive, columns: 14, frozenAt: 1 },
	play: async ({ canvasElement }) => {
		// A cell is inside the preview; the click reaches the host from there.
		await userEvent.click(cells(canvasElement)[0]);
		await waitFor(() =>
			expect(
				cells(canvasElement).every(
					(cell) => cell.style.backgroundColor === 'rgb(255, 255, 255)',
				),
			).toBe(true),
		);
	},
};
