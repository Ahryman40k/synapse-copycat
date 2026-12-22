import { Component, inject, signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import {
	applicationConfig,
	type Meta,
	moduleMetadata,
	type StoryObj,
} from '@storybook/angular';
import {
	type Mock,
	mockGroups,
	mockSlideshow,
	mockWallpapers,
	provideBackendApi,
	type Slideshow,
	unusedCommands,
	withMock,
} from '@synapse-copycat/backend-api';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { ApplicationStore } from '../../core/stores/application-store';
import { BackgroundsPage } from './backgrounds-page';

const FOLDER = '/home/you/Pictures/Wallpapers';
const path = (name: string) =>
	`${FOLDER}/${name.toLowerCase().replaceAll(' ', '-')}.jpg`;

/**
 * Driven by the real store over the stateful mock, not by frozen state.
 *
 * Arranging is the page's whole job — add, reorder, take out, point at a group
 * — and a fixture that only holds values cannot tell whether any of it works.
 */
const backend = (show: Partial<Slideshow> = {}): Mock => ({
	...unusedCommands(),
	...mockGroups(['XX0000000088', 'XX0000000226']),
	...mockWallpapers(),
	...mockSlideshow({ directories: [FOLDER], ...show }),
});

/**
 * The resolvers fill the store in the application; a story has to do it here.
 * Rendered only once the groups are in, so nothing asserts against a page that
 * has not been given its data yet.
 */
@Component({
	selector: 'backgrounds-page-story-host',
	imports: [BackgroundsPage],
	template: '@if (ready()) { <backgrounds-page /> }',
})
export class BackgroundsPageStoryHost {
	readonly #store = inject(ApplicationStore);
	protected readonly ready = signal(false);

	constructor() {
		void this.#store.getGroups().then(() => this.ready.set(true));
	}
}

/**
 * A real drag, driven end to end — the same helper the dashboard uses.
 *
 * The moves are stepped rather than jumped: `DragRef` only starts dragging once
 * the pointer has travelled past its threshold, and the drop list works out
 * what is under the pointer as it goes.
 */
const dragOnto = async (handle: Element, target: Element) => {
	const from = handle.getBoundingClientRect();
	const to = target.getBoundingClientRect();
	// ⚠️ `buttons` and `detail` are not decoration. The CDK drops a mousedown
	// with neither, reading it as `isFakeMousedownFromScreenReader` — which is
	// exactly what a default-constructed `MouseEvent` looks like, so the drag
	// silently never started.
	const at = (x: number, y: number) =>
		({
			bubbles: true,
			cancelable: true,
			clientX: x,
			clientY: y,
			button: 0,
			buttons: 1,
			detail: 1,
		}) as const;

	const startX = from.left + from.width / 2;
	const startY = from.top + from.height / 2;
	const endX = to.left + to.width / 2;
	const endY = to.top + to.height / 2;

	handle.dispatchEvent(new MouseEvent('mousedown', at(startX, startY)));
	await new Promise((resolve) => requestAnimationFrame(resolve));

	for (let step = 1; step <= 8; step++) {
		document.dispatchEvent(
			new MouseEvent(
				'mousemove',
				at(
					startX + ((endX - startX) * step) / 8,
					startY + ((endY - startY) * step) / 8,
				),
			),
		);
		await new Promise((resolve) => requestAnimationFrame(resolve));
	}

	// Checked before letting go, so a future breakage says "the drag never
	// started" instead of failing later on an order that never changed.
	if (!document.querySelector('.cdk-drag-preview')) {
		throw new Error('no drag started');
	}
	document.dispatchEvent(new MouseEvent('mouseup', at(endX, endY)));
	await new Promise((resolve) => requestAnimationFrame(resolve));
};

/** The names in the show, top to bottom. */
const shown = (canvasElement: HTMLElement) =>
	Array.from(
		canvasElement.querySelectorAll(
			'.wallpaper-playlist__entry .wallpaper-playlist__name',
		),
	).map((node) => node.textContent?.trim());

const meta: Meta<BackgroundsPage> = {
	// No .mdx beside this one, so Storybook generates the docs page.
	tags: ['autodocs'],
	component: BackgroundsPage,
	title: 'Synapse Application / Pages / Backgrounds',
	decorators: [moduleMetadata({ imports: [BackgroundsPageStoryHost] })],
	render: () => ({ template: '<backgrounds-page-story-host />' }),
};
export default meta;

type Story = StoryObj<BackgroundsPage>;

const withBackend = (show: Partial<Slideshow> = {}) =>
	applicationConfig({
		// A router for the links to the settings — none is navigated to here.
		providers: [provideRouter([]), provideBackendApi(withMock(backend(show)))],
	});

/** A folder read, nothing arranged yet. */
/**
 * The show's options sit behind the gear on the show's line, in a dialog —
 * which the CDK renders outside the story's canvas, at the end of the body.
 */
const openOptions = async (canvasElement: HTMLElement) => {
	await userEvent.click(
		await within(canvasElement).findByRole('button', {
			name: 'Options of the show',
		}),
	);
	return within(await within(document.body).findByRole('dialog'));
};

export const Default: Story = {
	decorators: [withBackend()],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await expect(await canvas.findByText(FOLDER)).toBeVisible();

		// ⚠️ Queried by selector, not by role: the thumbnails carry `alt=""`
		// because the tile already says the name, and an image with an empty
		// alt is presentational — it has no `img` role to find.
		//
		// The pictures arrive one at a time, after the tiles that hold them.
		// That progression is the fix for the folder that used to take seconds
		// to show anything, so waiting for it here is the assertion.
		await waitFor(async () => {
			await expect(
				canvasElement.querySelectorAll('.wallpaper-bank__tile img'),
			).toHaveLength(4);
		});
		await expect(canvas.getByText(/Nothing in the show yet/)).toBeVisible();
	},
};

/** Adding a picture moves it: into the show, and off the shelf. */
export const AddToTheShow: Story = {
	name: 'Adding a picture to the show',
	decorators: [withBackend()],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText(FOLDER);

		const add = await canvas.findAllByRole('button', {
			name: /^Add .+ to the show$/,
		});
		await userEvent.click(add[0] as HTMLElement);

		await waitFor(async () => {
			await expect(shown(canvasElement)).toEqual(['Harbour at dusk']);
		});
		// Off the shelf, not greyed out on it: three tiles still offer, and
		// nothing is left saying "In the show".
		await waitFor(async () => {
			await expect(
				canvas.getAllByRole('button', { name: /^Add .+ to the show$/ }),
			).toHaveLength(3);
		});
		await expect(
			canvas.queryByRole('button', { name: 'In the show' }),
		).toBeNull();
	},
};

/**
 * The order, rearranged by dragging.
 *
 * ⚠️ This is the only place the gesture is exercised at all — jsdom cannot
 * measure an element, so a spec can drive the buttons but never the drag.
 */
export const DragToReorder: Story = {
	name: 'Dragging an entry into a new position',
	decorators: [
		withBackend({
			playlist: [
				path('Harbour at dusk'),
				path('Pine slope'),
				path('Salt flat'),
			],
		}),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText(FOLDER);
		await expect(shown(canvasElement)).toEqual([
			'Harbour at dusk',
			'Pine slope',
			'Salt flat',
		]);

		const rows = canvasElement.querySelectorAll('.wallpaper-playlist__entry');
		const handle = rows[0]?.querySelector('.wallpaper-playlist__grip');
		if (!handle || !rows[2]) throw new Error('the show did not render');

		await dragOnto(handle, rows[2]);

		// The drop reorders the DOM at once; the arrangement is saved and read
		// back after, so the assertion waits for the state rather than the
		// gesture.
		await waitFor(async () => {
			await expect(shown(canvasElement)).toEqual([
				'Pine slope',
				'Salt flat',
				'Harbour at dusk',
			]);
		});
	},
};

/**
 * The same rearrangement, without a pointer.
 *
 * ⚠️ Neither the CDK nor the platform has a keyboard equivalent for dragging,
 * so the arrows are the real control and the drag is the shortcut. A story for
 * each, because a regression in either one is invisible from the other.
 */
export const ArrowsToReorder: Story = {
	name: 'Rearranging without a pointer',
	decorators: [
		withBackend({
			playlist: [path('Harbour at dusk'), path('Pine slope')],
		}),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText(FOLDER);

		// The grip takes the keyboard: focus it, then →.
		const grip = await canvas.findByRole('button', {
			name: /^Move Harbour at dusk/,
		});
		grip.focus();
		await userEvent.keyboard('{ArrowRight}');

		await waitFor(async () => {
			await expect(shown(canvasElement)).toEqual([
				'Pine slope',
				'Harbour at dusk',
			]);
		});
	},
};

/**
 * A picture the bank no longer holds.
 *
 * Missing is a state, not a removal: an unplugged drive comes back, and
 * dropping the entry silently would lose an arrangement nobody changed.
 */
export const AMissingPicture: Story = {
	name: 'A picture that is not there right now',
	decorators: [
		withBackend({
			playlist: [path('Harbour at dusk'), `${FOLDER}/on-the-other-drive.jpg`],
		}),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await expect(
			await canvas.findByText('on-the-other-drive.jpg'),
		).toBeVisible();
	},
};

/** Every control the rotation has, on one page. */
export const TheArrangement: Story = {
	name: 'The timer, the order and the battery',
	decorators: [
		withBackend({
			enabled: true,
			everyMinutes: 45,
			order: 'shuffle',
			fit: 'contain',
			playlist: [path('Harbour at dusk'), path('Pine slope')],
		}),
	],
	play: async ({ canvasElement }) => {
		const options = await openOptions(canvasElement);

		await expect(
			await options.findByText('Change every 45 minutes'),
		).toBeVisible();
		await expect(options.getByRole('combobox', { name: 'Order' })).toHaveValue(
			'shuffle',
		);
		await expect(
			options.getByRole('switch', {
				name: /Hold the rotation while unplugged/,
			}),
		).toBeChecked();
		await expect(options.getByText('Stop below 20%')).toBeVisible();

		// Closed by its own button, and gone.
		await userEvent.click(options.getByRole('button', { name: 'Close' }));
		await waitFor(() =>
			expect(within(document.body).queryByRole('dialog')).toBeNull(),
		);
	},
};

/**
 * A machine where nothing can set a wallpaper.
 *
 * ⚠️ A real situation, not a failure to look. The page states it rather than
 * offering a control that silently does nothing — and with no setter there is
 * no fit to offer either.
 */
export const NothingCanSetIt: Story = {
	name: 'A desktop none of the adapters know',
	decorators: [
		applicationConfig({
			providers: [
				provideRouter([]),
				provideBackendApi(
					withMock({
						...unusedCommands(),
						...mockGroups([]),
						...mockWallpapers([]),
						...mockSlideshow({ directories: [FOLDER] }),
					}),
				),
			],
		}),
	],
	play: async ({ canvasElement }) => {
		const options = await openOptions(canvasElement);

		await expect(
			await options.findByText(/no fit setting to give/),
		).toBeVisible();
		await expect(
			options.getByText(/None of these was found here/),
		).toBeVisible();
		await userEvent.click(options.getByRole('button', { name: 'Close' }));
	},
};
