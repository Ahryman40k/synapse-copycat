import type { Meta, StoryObj } from '@storybook/angular';
import { expect, userEvent, within } from 'storybook/test';
import { DirectionPicker } from './direction-picker';

const meta: Meta<DirectionPicker> = {
	component: DirectionPicker,
	title: 'UI library / Direction picker',
};
export default meta;

type Story = StoryObj<DirectionPicker>;

export const Default: Story = {
	name: 'Direction picker',
	render: () => ({
		template: '<syn-direction-picker ariaLabel="Direction" />',
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole('radio', { name: 'Down and left' }));
		await expect(
			canvas.getByRole('radio', { name: 'Down and left' }),
		).toHaveAttribute('aria-checked', 'true');
		await userEvent.keyboard('{ArrowRight}');
		await expect(canvas.getByRole('radio', { name: 'Left' })).toHaveFocus();
	},
};

export const Disabled: Story = {
	name: 'Direction picker, disabled',
	render: () => ({
		template: '<syn-direction-picker value="down" [disabled]="true" />',
	}),
};
