import { DialogRef } from '@angular/cdk/dialog';
import { Component, inject, signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import {
	mockSlideshow,
	mockWallpapers,
	provideBackendApi,
	unusedCommands,
	withMock,
} from '@synapse-copycat/backend-api';
import {
	applicationConfig,
	type Meta,
	moduleMetadata,
	type StoryObj,
} from '@storybook/angular';
import { expect, waitFor, within } from 'storybook/test';
import { WallpapersStore } from '../../../core/stores/wallpapers-store';
import { ShowOptions } from './show-options';

/**
 * The dialog's content, shown in place: the store loaded first, as the page
 * does, and a `DialogRef` that only notes it was closed.
 */
@Component({
	selector: 'show-options-story-host',
	imports: [ShowOptions],
	template: `@if (ready()) {
		<show-options />
	}`,
})
export class ShowOptionsStoryHost {
	readonly #library = inject(WallpapersStore);
	protected readonly ready = signal(false);

	constructor() {
		void this.#library.load().then(() => this.ready.set(true));
	}
}

const meta: Meta<ShowOptions> = {
	// No .mdx beside this one, so Storybook generates the docs page.
	tags: ['autodocs'],
	component: ShowOptions,
	title: 'Synapse Application / Pages / Backgrounds / show options',
	decorators: [
		moduleMetadata({ imports: [ShowOptionsStoryHost] }),
		applicationConfig({
			providers: [
				provideRouter([]),
				{ provide: DialogRef, useValue: { close: () => undefined } },
				provideBackendApi(
					withMock({
						...unusedCommands(),
						...mockWallpapers(),
						...mockSlideshow({
							directories: ['/home/you/Pictures/Wallpapers'],
							everyMinutes: 30,
						}),
					}),
				),
			],
		}),
	],
	render: () => ({ template: '<show-options-story-host />' }),
};
export default meta;

type Story = StoryObj<ShowOptions>;

/** The four settings of the show, two by two. */
export const Default: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(canvas.getByText('Change every 30 minutes')).toBeVisible(),
		);
		for (const section of [
			'When it plays',
			'On battery',
			'Thumbnails kept',
			'What this machine has',
		]) {
			await expect(
				canvas.getByRole('heading', { name: section }),
			).toBeVisible();
		}
		await expect(canvas.getByRole('button', { name: 'Close' })).toBeVisible();
	},
};
