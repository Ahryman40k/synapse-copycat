import { provideRouter } from '@angular/router';
import {
	mockGroups,
	provideBackendApi,
	unusedCommands,
	withMock,
} from '@synapse-copycat/backend-api';
import {
	applicationConfig,
	type Meta,
	type StoryObj,
} from '@storybook/angular';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { StudioPage } from './studio-page';

const meta: Meta<StudioPage> = {
	// No .mdx beside this one, so Storybook generates the docs page.
	tags: ['autodocs'],
	component: StudioPage,
	title: 'Synapse Application / Pages / Studio',
	decorators: [
		applicationConfig({
			providers: [
				provideRouter([]),
				provideBackendApi(
					withMock({
						...unusedCommands(),
						...mockGroups(['XX0000000088'], '#0044ff'),
					}),
				),
			],
		}),
	],
};
export default meta;
type Story = StoryObj<StudioPage>;

/**
 * A base, a layer over it, an effect stacked in that layer: the whole model
 * in three clicks — and given to the desk's group as a copy.
 */
export const Composing: Story = {
	name: 'Composing, and giving it to a group',
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', { name: '+ Layer' }),
		);
		await userEvent.click(canvas.getByRole('button', { name: '+ Effect' }));
		await expect(
			canvas.getByRole('heading', { name: 'Effect 2' }),
		).toBeVisible();

		await userEvent.type(
			canvas.getByRole('textbox', { name: 'Name' }),
			'Night desk',
		);
		await userEvent.click(canvas.getByRole('button', { name: 'Save' }));
		await expect(await canvas.findByText('Saved Night desk.')).toBeVisible();

		await waitFor(() =>
			expect(
				canvas.getByRole('combobox', { name: 'Group to give it to' }),
			).toBeEnabled(),
		);
		await userEvent.selectOptions(
			canvas.getByRole('combobox', { name: 'Group to give it to' }),
			'0',
		);
		await userEvent.click(canvas.getByRole('button', { name: 'Give' }));
		await expect(
			await canvas.findByText(/All devices now shows Night desk/),
		).toBeVisible();
	},
};

/**
 * A layer over four keys: picked on the keyboard drawn key by key, the
 * preview above showing only those lit.
 */
export const WhereItLands: Story = {
	name: 'Picking the keys a layer lands on',
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', { name: '+ Layer' }),
		);
		await userEvent.click(canvas.getByRole('button', { name: 'None' }));
		for (const key of ['W', 'A', 'S', 'D']) {
			await userEvent.click(canvas.getByRole('gridcell', { name: key }));
		}
		await expect(canvas.getByText('4 of 132')).toBeVisible();
		await expect(canvas.getByRole('gridcell', { name: 'W' })).toHaveAttribute(
			'aria-selected',
			'true',
		);
	},
};
