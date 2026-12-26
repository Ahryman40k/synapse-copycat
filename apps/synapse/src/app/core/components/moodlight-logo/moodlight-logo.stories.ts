import type { Meta, StoryObj } from '@storybook/angular';
import { expect, within } from 'storybook/test';
import { MoodlightLogo } from './moodlight-logo';

const meta: Meta<MoodlightLogo> = {
	// No .mdx beside this one, so Storybook generates the docs page.
	tags: ['autodocs'],
	component: MoodlightLogo,
	title: 'Synapse application / Components / Moodlight logo',
};

export default meta;
type Story = StoryObj<MoodlightLogo>;

/**
 * Pick a device colour in the toolbar: the light follows it, and the
 * ring inside it flips between dark and light to stay visible.
 */
export const Default: Story = {
	name: 'Moodlight logo',
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await expect(canvas.getByRole('img', { name: 'Moodlight' })).toBeVisible();
	},
};

/** It takes its size from the text around it, like any other mark. */
export const Sizes: Story = {
	render: () => ({
		template: `
			<div style="display:flex; align-items:center; gap:1rem">
				<moodlight-logo style="font-size:1em"></moodlight-logo>
				<moodlight-logo style="font-size:2em"></moodlight-logo>
				<moodlight-logo style="font-size:4em"></moodlight-logo>
			</div>
		`,
	}),
};
