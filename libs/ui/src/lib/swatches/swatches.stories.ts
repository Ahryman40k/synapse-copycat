import type { Meta, StoryObj } from '@storybook/angular';
import { expect, within } from 'storybook/test';
import { Swatches } from './swatches';

const meta: Meta<Swatches> = {
	component: Swatches,
	title: 'UI library / Swatches',
};
export default meta;

type Story = StoryObj<Swatches>;

export const Default: Story = {
	name: 'Swatches default',
	render: () => ({
		template: `<syn-swatches [colours]="['#ef285e', '#b07a1f', '#37de95', '#2aab9f', '#2391c3']" />`,
	}),
	play: async ({ canvasElement }) => {
		const strip = within(canvasElement).getByRole('img');
		await expect(strip).toHaveAccessibleName(
			'Colours: #ef285e, #b07a1f, #37de95, #2aab9f, #2391c3',
		);
	},
};

export const Named: Story = {
	name: 'Swatches with a name',
	render: () => ({
		template: `<syn-swatches ariaLabel="Harbour at dusk's colours" [colours]="['#1d3557', '#457b9d', '#e63946']" />`,
	}),
};

/** A near-black and a near-white still have an edge against the surface. */
export const Extremes: Story = {
	name: 'Swatches at the extremes',
	render: () => ({
		template: `<syn-swatches [colours]="['#050505', '#fafafa', '#272a2c']" />`,
	}),
};

/** Sized from outside, with the two custom properties. */
export const Large: Story = {
	name: 'Swatches, larger',
	render: () => ({
		template: `<syn-swatches style="--syn-swatch-width: 2.5rem; --syn-swatch-height: 2.5rem" [colours]="['#ef285e', '#37de95', '#2391c3']" />`,
	}),
};
