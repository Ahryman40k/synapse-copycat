import { Component, inject, signal } from '@angular/core';
import {
	mockSlideshow,
	mockWallpapers,
	provideBackendApi,
	type Slideshow,
	unusedCommands,
	withMock,
} from '@synapse-copycat/backend-api';
import { Panel } from '@synapse-copycat/ui';
import {
	applicationConfig,
	type Meta,
	moduleMetadata,
	type StoryObj,
} from '@storybook/angular';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { WallpapersStore } from '../../../core/stores/wallpapers-store';
import { WallpaperBank } from './wallpaper-bank';

const FOLDER = '/home/you/Pictures/Wallpapers';

/** The page's job, done here: load the store, then frame the bank. */
@Component({
	selector: 'wallpaper-bank-story-host',
	imports: [Panel, WallpaperBank],
	template: `
		@if (ready()) {
			<syn-panel style="display: block">
				<wallpaper-bank />
			</syn-panel>
		}
	`,
})
export class WallpaperBankStoryHost {
	readonly #library = inject(WallpapersStore);
	protected readonly ready = signal(false);

	constructor() {
		void this.#library.load().then(() => this.ready.set(true));
	}
}

const meta: Meta<WallpaperBank> = {
	// No .mdx beside this one, so Storybook generates the docs page.
	tags: ['autodocs'],
	component: WallpaperBank,
	title: 'Synapse Application / Pages / Backgrounds / bank',
	decorators: [moduleMetadata({ imports: [WallpaperBankStoryHost] })],
	render: () => ({ template: '<wallpaper-bank-story-host />' }),
};
export default meta;

type Story = StoryObj<WallpaperBank>;

const withShow = (show: Partial<Slideshow> = {}) =>
	applicationConfig({
		providers: [
			provideBackendApi(
				withMock({
					...unusedCommands(),
					...mockWallpapers(),
					...mockSlideshow(show),
				}),
			),
		],
	});

/** A folder read: four pictures on the shelf. */
export const Default: Story = {
	decorators: [withShow({ directories: [FOLDER] })],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText(FOLDER)).toBeVisible();
		await waitFor(async () => {
			await expect(
				canvas.getAllByRole('button', { name: 'Add to the show' }),
			).toHaveLength(4);
		});

		// Added, it leaves the shelf: the show is somewhere else.
		await userEvent.click(
			canvas.getAllByRole('button', { name: 'Add to the show' })[0],
		);
		await waitFor(async () => {
			await expect(
				canvas.getAllByRole('button', { name: 'Add to the show' }),
			).toHaveLength(3);
		});
	},
};

/** No folder yet — and on the browser path, no picker to choose one with. */
export const NoFolder: Story = {
	decorators: [withShow()],
};
