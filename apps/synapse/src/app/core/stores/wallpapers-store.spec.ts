import { TestBed } from '@angular/core/testing';
import {
	type Mock,
	mockSlideshow,
	mockWallpapers,
	provideBackendApi,
	unusedCommands,
	withMock,
} from '@synapse-copycat/backend-api';
import { WallpapersStore } from './wallpapers-store';

/**
 * The wallpaper library, on its own.
 *
 * Its own store because which picture someone is looking at is one page's
 * business — and what leaves it is a palette, so nothing else has to learn that
 * an image was involved.
 *
 * ⚠️ **Nothing is remembered here any more.** The arrangement used to keep the
 * folder in `localStorage`; it lives in `slideshow.json` now, because the
 * rotation reads it with no window open and a preference only the webview can
 * see would be invisible to it. The tests that pinned the storage are gone with
 * it — what replaces them is that a second store reads the same arrangement
 * back off the backend.
 */
const FOLDER = '/home/you/Pictures/Wallpapers';
const HARBOUR = `${FOLDER}/harbour-at-dusk.jpg`;

/**
 * A backend for one run. Held as a value rather than built inside `setup`, so a
 * second store can be given the *same* one — which is what "a fresh launch"
 * means here: new component tree, same disk.
 */
const backend = (extra: Partial<Mock> = {}): Mock => ({
	...unusedCommands(),
	...mockWallpapers(),
	...mockSlideshow(),
	...extra,
});

const setup = (mock: Mock = backend()) => {
	TestBed.configureTestingModule({
		providers: [provideBackendApi(withMock(mock))],
	});
	return TestBed.inject(WallpapersStore);
};

describe('WallpapersStore', () => {
	it('starts with nothing arranged', async () => {
		const store = setup();

		await store.load();

		expect(store.show().directories).toEqual([]);
		expect(store.bank()).toEqual([]);
		expect(store.chosen()).toBeUndefined();
	});

	it('adds a folder and lists what is in it', async () => {
		const store = setup();
		await store.load();

		await store.addFolder();

		expect(store.show().directories).toEqual([FOLDER]);
		expect(store.bank().length).toBeGreaterThan(0);
	});

	it('lists names only — a thumbnail is fetched per tile', async () => {
		// ⚠️ The whole point of the split. A listing that carried its
		// thumbnails was around 36 KB apiece, so two hundred pictures was seven
		// megabytes in one reply. A cache makes that quick to rebuild; it does
		// not make it small.
		const store = setup();
		await store.load();
		await store.addFolder();

		expect(Object.keys(store.thumbnails())).toEqual([]);

		await store.thumbnail(HARBOUR);

		expect(store.thumbnails()[HARBOUR]).toContain('data:image/svg+xml');
	});

	it('asks for a thumbnail once', async () => {
		const store = setup();
		await store.load();
		await store.addFolder();
		await store.thumbnail(HARBOUR);
		const first = store.thumbnails()[HARBOUR];

		await store.thumbnail(HARBOUR);

		expect(store.thumbnails()[HARBOUR]).toBe(first);
	});

	it('does nothing when the folder dialog is dismissed', async () => {
		// ⚠️ Not an error. Changing your mind is a thing people do, and an
		// interface that complains about it is worse than one that says nothing.
		const store = setup(backend({ choose_wallpaper_folder: null }));
		await store.load();

		await store.addFolder();

		expect(store.show().directories).toEqual([]);
	});

	it('does not add the same folder twice', async () => {
		const store = setup();
		await store.load();
		await store.addFolder();

		await store.addFolder();

		expect(store.show().directories).toEqual([FOLDER]);
	});

	it('empties the bank when the last folder goes', async () => {
		const store = setup();
		await store.load();
		await store.addFolder();

		await store.removeFolder(FOLDER);

		expect(store.bank()).toEqual([]);
	});

	it('puts a chosen picture back down when it is chosen again', async () => {
		const store = setup();
		await store.load();
		await store.addFolder();

		await store.choose(HARBOUR);
		expect(store.chosen()).toBe(HARBOUR);
		expect(store.chosenPalette().length).toBeGreaterThan(1);

		await store.choose(HARBOUR);
		expect(store.chosen()).toBeUndefined();
	});

	it('keeps the bank and the playlist as different things', async () => {
		// Twenty photographs available, five in the show. Conflating them is the
		// mistake the shape exists to prevent.
		const store = setup();
		await store.load();
		await store.addFolder();

		await store.addToPlaylist(HARBOUR);

		expect(store.bank()).toHaveLength(4);
		expect(store.entries()).toEqual([
			{ state: 'present', path: HARBOUR, name: 'Harbour at dusk' },
		]);
		expect(store.available()).toHaveLength(3);
	});

	it('does not put the same picture in the show twice', async () => {
		const store = setup();
		await store.load();
		await store.addFolder();

		await store.addToPlaylist(HARBOUR);
		await store.addToPlaylist(HARBOUR);

		expect(store.show().playlist).toEqual([HARBOUR]);
	});

	it('moves an entry to where it was dropped', async () => {
		const store = setup();
		await store.load();
		await store.addFolder();
		for (const listed of store.bank()) await store.addToPlaylist(listed.path);
		const [first, second, third, fourth] = store.show().playlist;

		await store.reorder(0, 2);

		expect(store.show().playlist).toEqual([second, third, first, fourth]);
	});

	it('keeps a picture the bank no longer holds, and calls it missing', async () => {
		// ⚠️ An unplugged drive is not the same event as a picture taken out of
		// the list. Dropping the first silently would lose an arrangement
		// nobody changed.
		const store = setup();
		await store.load();
		await store.addFolder();
		await store.addToPlaylist(`${FOLDER}/gone.jpg`);

		await store.removeFolder(FOLDER);

		expect(store.show().playlist).toHaveLength(1);
		expect(store.entries()).toEqual([
			{ state: 'missing', path: `${FOLDER}/gone.jpg` },
		]);
	});

	it('reads the arrangement back on a fresh launch', async () => {
		// What replaces the old `localStorage` test: the folders survive because
		// the backend holds them, which is also how the rotation sees them with
		// no window open.
		const disk = backend();
		const store = setup(disk);
		await store.load();
		await store.addFolder();
		await store.patch({ everyMinutes: 45, order: 'shuffle' });

		// A new injector over the same backend, as a second launch would build.
		TestBed.resetTestingModule();
		const next = setup(disk);
		await next.load();

		expect(next.show().directories).toEqual([FOLDER]);
		expect(next.show().everyMinutes).toBe(45);
		expect(next.show().order).toBe('shuffle');
	});

	it('reports only the fits the setter here can honour', async () => {
		const store = setup();

		await store.load();

		expect(store.fits()).toEqual(['fill', 'contain', 'centre']);
	});

	it('empties the thumbnails with the cache', async () => {
		const store = setup();
		await store.load();
		await store.addFolder();
		await store.thumbnail(HARBOUR);

		await store.clearCache();

		expect(store.thumbnails()).toEqual({});
		expect(store.cache()).toEqual({ bytes: 0, files: 0 });
	});
});

describe('WallpapersStore, against a backend that answers badly', () => {
	let warn: ReturnType<typeof vi.spyOn>;

	beforeEach(() => {
		warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
	});

	afterEach(() => warn.mockRestore());

	it('reports a setter it cannot name rather than showing nothing happened', async () => {
		// The command resolved, so the wallpaper *was* set — only the name of
		// what did it is unreadable.
		const store = setup(backend({ set_wallpaper: 42 as never }));
		await store.load();
		await store.addFolder();
		await store.choose(HARBOUR);

		await store.showNow();

		expect(store.lastSet()).toEqual({ setter: 'an unnamed setter' });
	});

	it('says what went wrong rather than looking like nothing was clicked', async () => {
		const store = setup(
			backend({
				set_wallpaper: () => {
					throw new Error('no wallpaper setter found');
				},
			}),
		);
		await store.load();
		await store.addFolder();
		await store.choose(HARBOUR);

		await store.showNow();

		expect(store.lastSet()?.problem).toContain('no wallpaper setter found');
	});

	it('keeps the grid when one picture has no thumbnail', async () => {
		// One unreadable image must not empty the grid. The tile shows its name
		// and no picture, which is the truth.
		const store = setup();
		await store.load();
		await store.addFolder();

		await store.thumbnail(`${FOLDER}/gone.jpg`);

		expect(store.thumbnails()[`${FOLDER}/gone.jpg`]).toBeUndefined();
		expect(store.bank()).toHaveLength(4);
		expect(warn).toHaveBeenCalled();
	});

	it('keeps what was arranged when the backend refuses to save it', async () => {
		// ⚠️ Snapping the interface back would look like the click was ignored.
		// The next read says what the backend really holds.
		const store = setup(
			backend({
				set_slideshow: () => {
					throw new Error('read-only filesystem');
				},
			}),
		);
		await store.load();

		await store.patch({ everyMinutes: 30 });

		expect(store.show().everyMinutes).toBe(30);
		expect(warn).toHaveBeenCalled();
	});
});
