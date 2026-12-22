import { Component, signal } from '@angular/core';
import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';
import { expect, userEvent, within } from 'storybook/test';
import { Transport, type TransportStep } from './transport';

/**
 * A consumer, as the transport expects one: it owns the list and where it is,
 * and acts on each move. Nothing here is the transport's business — which is
 * the point the story makes.
 */
@Component({
	selector: 'syn-transport-story-host',
	imports: [Transport],
	template: `
		<syn-transport
			[(playing)]="playing"
			ariaLabel="Example player"
			(step)="go($event)"
		/>
		<p>{{ playing() ? 'Playing' : 'Paused' }} — {{ items[index()] }}</p>
	`,
})
class TransportStoryHost {
	protected readonly items = ['One', 'Two', 'Three', 'Four'];
	protected readonly index = signal(0);
	protected readonly playing = signal(false);

	protected go(step: TransportStep): void {
		const count = this.items.length;
		const now = this.index();
		this.index.set(
			{
				first: 0,
				previous: (now + count - 1) % count,
				next: (now + 1) % count,
				last: count - 1,
			}[step],
		);
	}
}

const meta: Meta<Transport> = {
	component: Transport,
	title: 'UI library / Transport',
	decorators: [moduleMetadata({ imports: [TransportStoryHost] })],
};
export default meta;

type Story = StoryObj<Transport>;

export const Default: Story = {
	name: 'Transport',
	render: () => ({ template: '<syn-transport-story-host />' }),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole('button', { name: 'Last' }));
		await expect(canvas.getByText('Paused — Four')).toBeVisible();
		await userEvent.click(canvas.getByRole('button', { name: 'Next' }));
		await expect(canvas.getByText('Paused — One')).toBeVisible();
		await userEvent.click(canvas.getByRole('button', { name: 'Play' }));
		await expect(canvas.getByText('Playing — One')).toBeVisible();
	},
};

export const Disabled: Story = {
	name: 'Transport, nothing to play',
	render: () => ({ template: '<syn-transport [disabled]="true" />' }),
};
