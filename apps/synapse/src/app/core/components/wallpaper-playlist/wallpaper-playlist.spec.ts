import { TestBed } from '@angular/core/testing';
import {
	BackendApi,
	emptySlideshow,
	mockSlideshow,
	mockWallpapers,
	provideBackendApi,
	unusedCommands,
	withMock,
} from '@synapse-copycat/backend-api';
import { fireEvent, render, screen, waitFor } from '@testing-library/angular';
import { WallpapersStore } from '../../stores/wallpapers-store';
import { WallpaperPlaylist } from './wallpaper-playlist';

const FOLDER = '/home/you/Pictures/Wallpapers';
const HARBOUR = `${FOLDER}/harbour-at-dusk.jpg`;
const PINE = `${FOLDER}/pine-slope.jpg`;

/**
 * The playlist on its own, the way a floating panel would hold it: no page
 * around it, and the store loaded by the host — here, by the test.
 */
const setup = async (playlist: string[], enabled = true) => {
	const rendered = await render(WallpaperPlaylist, {
		providers: [
			provideBackendApi(
				withMock({
					...unusedCommands(),
					...mockWallpapers(),
					...mockSlideshow({ directories: [FOLDER], playlist, enabled }),
				}),
			),
		],
	});
	const library = TestBed.inject(WallpapersStore);
	await library.load();
	rendered.fixture.detectChanges();
	return { ...rendered, library };
};

const names = () =>
	screen
		.getAllByRole('listitem')
		.map((row) =>
			row.querySelector('.wallpaper-playlist__name')?.textContent?.trim(),
		);

describe('WallpaperPlaylist', () => {
	it('says the show is empty rather than showing nothing', async () => {
		await setup([]);

		expect(screen.getByText(/Nothing in the show yet/)).toBeVisible();
		expect(screen.queryByRole('list')).toBeNull();
	});

	it('carries no frame and no heading of its own', async () => {
		await setup([HARBOUR]);

		// Whoever places it names it — a panel title here would be doubled.
		expect(screen.queryByRole('heading')).toBeNull();
		expect(document.querySelector('wallpaper-playlist syn-panel')).toBeNull();
	});

	it('lists the show in order, each row with its picture and its colours', async () => {
		const { fixture, library } = await setup([PINE, HARBOUR]);

		await waitFor(() => {
			fixture.detectChanges();
			expect(names()).toEqual(['Pine slope', 'Harbour at dusk']);
			expect(
				screen.getByRole('img', { name: 'Harbour at dusk colours' }),
			).toBeInTheDocument();
			expect(
				screen.getByRole('img', { name: 'Pine slope colours' }),
			).toBeInTheDocument();
		});

		// Its own thumbnails: nothing else on screen asked for them.
		await waitFor(() => {
			expect(library.thumbnails()[PINE]).toBeTruthy();
			expect(library.thumbnails()[HARBOUR]).toBeTruthy();
		});
	});

	it('reorders from the grip with the arrow keys, the keyboard path of the drag', async () => {
		const { fixture, library } = await setup([HARBOUR, PINE]);

		const grip = screen.getByRole('button', {
			name: 'Move Pine slope, 2 of 2',
		});
		fireEvent.keyDown(grip, { key: 'ArrowLeft' });

		await waitFor(() => {
			fixture.detectChanges();
			expect(library.show().playlist).toEqual([PINE, HARBOUR]);
			expect(names()).toEqual(['Pine slope', 'Harbour at dusk']);
		});

		// The ends cannot go further, and any other key is left alone.
		fireEvent.keyDown(
			screen.getByRole('button', { name: /^Move Pine slope/ }),
			{
				key: 'ArrowLeft',
			},
		);
		fireEvent.keyDown(screen.getByRole('button', { name: /^Move Harbour/ }), {
			key: 'Enter',
		});
		await fixture.whenStable();
		expect(library.show().playlist).toEqual([PINE, HARBOUR]);
	});

	it('lays the show out as cards: rank and name on top, picture, colours', async () => {
		const { fixture } = await setup([HARBOUR]);

		await waitFor(() => {
			fixture.detectChanges();
			const card = screen.getByRole('listitem');
			expect(
				card.querySelector('.wallpaper-playlist__position')?.textContent,
			).toBe('1');
			expect(
				card.querySelector('.wallpaper-playlist__preview img'),
			).not.toBeNull();
			expect(
				screen.getByRole('img', { name: 'Harbour at dusk colours' }),
			).toBeInTheDocument();
		});
	});

	it('takes a picture out of the show', async () => {
		const { fixture, library } = await setup([HARBOUR, PINE]);

		screen
			.getByRole('button', { name: 'Take Harbour at dusk out of the show' })
			.click();

		await waitFor(() => {
			fixture.detectChanges();
			expect(library.show().playlist).toEqual([PINE]);
		});
	});

	it('keeps a picture that is not there right now, and says so', async () => {
		await setup([`${FOLDER}/gone.jpg`]);

		expect(screen.getByText('gone.jpg')).toBeVisible();
		expect(screen.getByText('Not there right now')).toBeVisible();
		expect(screen.queryByRole('img', { name: /colours/ })).toBeNull();
	});

	describe('the picture on the desktop', () => {
		/** What the backend tells the window after a rotation. */
		const rotateTo = (playing: string, playlist = [HARBOUR, PINE]) =>
			TestBed.inject(BackendApi).emit('slideshow_changed', {
				...emptySlideshow(),
				enabled: true,
				directories: [FOLDER],
				playlist,
				playing,
			});

		const card = (name: string) =>
			screen
				.getAllByRole('listitem')
				.find((row) => row.textContent?.includes(name));

		it('marks nothing before the first rotation', async () => {
			await setup([HARBOUR, PINE]);

			expect(screen.queryByText(/Now showing/)).toBeNull();
			expect(document.querySelector('[aria-current]')).toBeNull();
		});

		it('follows the rotation as the backend announces it', async () => {
			const { fixture } = await setup([HARBOUR, PINE]);

			rotateTo(PINE);
			fixture.detectChanges();

			expect(card('Pine slope')?.getAttribute('aria-current')).toBe('true');
			expect(card('Pine slope')?.textContent).toContain('Now showing');
			expect(card('Harbour at dusk')?.hasAttribute('aria-current')).toBe(false);

			rotateTo(HARBOUR);
			fixture.detectChanges();
			expect(card('Harbour at dusk')?.getAttribute('aria-current')).toBe(
				'true',
			);
		});

		it('takes only the position — an edit on its way is not overwritten', async () => {
			const { fixture, library } = await setup([HARBOUR, PINE]);

			// The reader has reordered; the backend's announcement still
			// carries the old order.
			await library.reorder(1, 0);
			rotateTo(HARBOUR, [HARBOUR, PINE]);
			fixture.detectChanges();

			expect(names()).toEqual(['Pine slope', 'Harbour at dusk']);
			expect(card('Harbour at dusk')?.getAttribute('aria-current')).toBe(
				'true',
			);
		});

		it('says "last shown" when the show is switched off', async () => {
			const { fixture } = await setup([HARBOUR, PINE], false);

			rotateTo(PINE);
			fixture.detectChanges();

			expect(card('Pine slope')?.textContent).toContain('Last shown');
		});
	});
});
