import { Component, inject, input, signal } from '@angular/core';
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
import { expect, waitFor, within } from 'storybook/test';
import { WallpapersStore } from '../../stores/wallpapers-store';
import { WallpaperPlaylist } from './wallpaper-playlist';

const FOLDER = '/home/you/Pictures/Wallpapers';
const path = (name: string) =>
	`${FOLDER}/${name.toLowerCase().replaceAll(' ', '-')}.jpg`;

/**
 * The host's job, done here: load the store once, then show the list. Framed
 * in a panel the way the backgrounds page frames it — the frame is the host's,
 * which is the point the stories make.
 */
@Component({
	selector: 'wallpaper-playlist-story-host',
	imports: [Panel, WallpaperPlaylist],
	template: `
		@if (ready()) {
			<syn-panel style="display: block; max-width: 60rem">
				<wallpaper-playlist [screenRatio]="screenRatio()" />
			</syn-panel>
		}
	`,
})
export class WallpaperPlaylistStoryHost {
	readonly #library = inject(WallpapersStore);
	protected readonly ready = signal(false);
	/** Pinned, so the story looks the same on any monitor. */
	readonly screenRatio = input<number | undefined>(16 / 9);

	constructor() {
		void this.#library.load().then(() => this.ready.set(true));
	}
}

const meta: Meta<WallpaperPlaylist> = {
	// No .mdx beside this one, so Storybook generates the docs page.
	tags: ['autodocs'],
	component: WallpaperPlaylist,
	title: 'Synapse application / Components / wallpaper playlist',
	decorators: [moduleMetadata({ imports: [WallpaperPlaylistStoryHost] })],
	render: () => ({ template: '<wallpaper-playlist-story-host />' }),
};
export default meta;

type Story = StoryObj<WallpaperPlaylist>;

const withShow = (show: Partial<Slideshow> = {}) =>
	applicationConfig({
		providers: [
			provideBackendApi(
				withMock({
					...unusedCommands(),
					...mockWallpapers(),
					...mockSlideshow({ directories: [FOLDER], ...show }),
				}),
			),
		],
	});

/** Three pictures, each row with its thumbnail and its colours. */
export const Default: Story = {
	decorators: [
		withShow({
			playlist: [
				path('Neon alley'),
				path('Harbour at dusk'),
				path('Pine slope'),
			],
		}),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(async () => {
			await expect(
				canvas.getByRole('img', { name: 'Neon alley colours' }),
			).toBeVisible();
			await expect(
				canvas.getByRole('img', { name: 'Pine slope colours' }),
			).toBeVisible();
		});
	},
};

/** Nothing arranged yet. */
export const Empty: Story = {
	decorators: [withShow()],
};

/** A picture on a drive that is unplugged: kept, and said to be missing. */
export const AMissingPicture: Story = {
	decorators: [
		withShow({ playlist: [path('Harbour at dusk'), `${FOLDER}/gone.jpg`] }),
	],
};

const SHOW = [path('Neon alley'), path('Harbour at dusk'), path('Pine slope')];

/**
 * A 32:9 screen and 16:9 pictures, filled: each is drawn whole, the part the
 * screen keeps is framed and the top and bottom it loses are dimmed.
 */
export const AWideScreen: Story = {
	decorators: [withShow({ playlist: SHOW, fit: 'fill' })],
	render: () => ({
		template: '<wallpaper-playlist-story-host [screenRatio]="32 / 9" />',
	}),
	play: async ({ canvasElement }) => {
		await waitFor(async () => {
			await expect(
				canvasElement.querySelectorAll('.wallpaper-playlist__frame'),
			).toHaveLength(3);
		});
	},
};

/** The same pictures fitted inside instead: nothing lost, bars at the sides. */
export const AWideScreenFittedInside: Story = {
	decorators: [withShow({ playlist: SHOW, fit: 'contain' })],
	render: () => ({
		template: '<wallpaper-playlist-story-host [screenRatio]="32 / 9" />',
	}),
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByRole('img', {
			name: 'Pine slope colours',
		});
		await expect(
			canvasElement.querySelectorAll('.wallpaper-playlist__frame'),
		).toHaveLength(0);
	},
};

/** A 16:9 screen and 16:9 pictures: the same shape, nothing to frame. */
export const ASameShapeScreen: Story = {
	decorators: [withShow({ playlist: SHOW, fit: 'fill' })],
	render: () => ({
		template: '<wallpaper-playlist-story-host [screenRatio]="16 / 9" />',
	}),
};

/**
 * The show running, on its second picture: that card is marked, and its
 * colours are the ones the show's groups are playing.
 */
export const NowShowing: Story = {
	decorators: [
		withShow({
			playlist: SHOW,
			enabled: true,
			playing: path('Harbour at dusk'),
		}),
	],
	play: async ({ canvasElement }) => {
		const tag = await within(canvasElement).findByText('▶ Now showing');
		await expect(tag.closest('li')).toHaveAttribute('aria-current', 'true');
		await expect(tag.closest('li')).toHaveTextContent('Harbour at dusk');
	},
};
