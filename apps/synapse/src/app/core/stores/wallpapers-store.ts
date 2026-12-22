import { computed, effect, inject, untracked } from '@angular/core';
import {
	patchState,
	signalStore,
	withComputed,
	withHooks,
	withMethods,
	withState,
} from '@ngrx/signals';
import {
	BackendApi,
	CacheSize,
	entriesOf,
	emptySlideshow,
	Listed,
	parsedList,
	parsedValue,
	type SetterChoice,
	type SlideshowStep,
	type Slideshow,
	SlideshowSchema,
	unplayed,
	WallpaperSetter,
} from '@synapse-copycat/backend-api';
import { safeParse, string } from 'valibot';

/**
 * The wallpaper library: a bank of images, a playlist drawn from it, and the
 * arrangement that plays them.
 *
 * **Its own store, separate from `ApplicationStore`.** Which picture someone is
 * looking at is one page's business and nothing else's — no other screen asks,
 * and no other screen should have to skip past it to find what it needs.
 *
 * ⚠️ **Here and not beside the page, because the page is a lazy chunk.** A
 * `providedIn: 'root'` store declared inside `backgrounds-page` would have its
 * code fetched with that page: it would not exist until someone had visited the
 * tab, and anything else reaching for it would drag the whole page in behind it.
 *
 * ⚠️ **The arrangement is no longer remembered here.** It used to keep the
 * chosen folder in `localStorage`, with a factory to avoid freezing the value
 * at module load. That is all gone: the folders live in `slideshow.json` beside
 * the groups, because the rotation reads them with no window open and a
 * preference only the webview can see would be invisible to it.
 *
 * What crosses back into the application is a **palette** — a list of colours,
 * with no idea an image was involved. That is what keeps a second source of
 * colours from having to be threaded through as another special case.
 */
type WallpapersState = {
	/** The arrangement, as the backend holds it. */
	show: Slideshow;

	/**
	 * Every image in the chosen folders. Derived from disk, never edited — the
	 * folders are the state, their contents are not.
	 */
	bank: Listed[];

	/**
	 * Thumbnails, filled in as tiles ask for them.
	 *
	 * ⚠️ Per tile rather than per folder. Listing used to answer with a
	 * thumbnail apiece — around 36 KB of base64 each, so 200 pictures was seven
	 * megabytes in one reply. A cache makes that quick to rebuild; it does not
	 * make it small.
	 */
	thumbnails: Record<string, string>;

	/** True while a folder is being read — it takes a moment, visibly. */
	reading: boolean;

	/**
	 * Each image's colours, once asked for. A cache rather than one palette:
	 * reordering the show back and forth must not re-decode the same picture.
	 *
	 * ⚠️ There is no "chosen" image held here any more. The panel's subject is
	 * the head of the show — see the `chosen` selector — so it is derived, and
	 * a stored choice could only ever disagree with the playlist.
	 */
	palettes: Record<string, string[]>;

	/**
	 * Where the reader is in the bank. Here rather than in the page so walking
	 * to another tab and back lands on the same page — the reason
	 * `activeSection` lives in `ApplicationStore`. `undefined` size means the
	 * paginator's first option.
	 */
	bankPageIndex: number;
	bankPageSize: number | undefined;

	/**
	 * Whether the page's configuration panels are open. Closed by default:
	 * the page leads with the pictures, and the rotation's settings are
	 * looked for rather than looked at.
	 */
	optionsOpen: boolean;

	/**
	 * What this machine can set a wallpaper with, most appropriate first.
	 *
	 * ⚠️ Empty is a real answer, not a failure to look — a desktop none of the
	 * adapters know is a situation the page has to be able to state.
	 */
	setters: WallpaperSetter[];

	/**
	 * Which fit modes the setter here can honour. Reported, never assumed: swww
	 * knows three, hyprpaper has no fit argument at all, and offering one the
	 * tool ignores is a silent no-op.
	 */
	fits: string[];

	/** What the thumbnail cache is holding, so it can be shown and emptied. */
	cache: CacheSize;

	/** What the last attempt to set a wallpaper said. Cleared by the next. */
	lastSet: { setter?: string; problem?: string } | undefined;
};

const initial = (): WallpapersState => ({
	show: emptySlideshow(),
	bank: [],
	thumbnails: {},
	reading: false,
	palettes: {},
	bankPageIndex: 0,
	bankPageSize: undefined,
	optionsOpen: false,
	setters: [],
	fits: [],
	cache: { bytes: 0, files: 0 },
	lastSet: undefined,
});

export const WallpapersStore = signalStore(
	{ providedIn: 'root' },
	withState<WallpapersState>(initial),

	withComputed((store) => ({
		/** The playlist, saying which entries are still in the bank. */
		entries: computed(() => entriesOf(store.show().playlist, store.bank())),
		/**
		 * What will set the wallpaper, as the show's choice comes to here —
		 * `undefined` when nothing can. The backend resolves the same choice
		 * the same way.
		 */
		setterName: computed(() => {
			const choice = store.show().setter;
			if (choice.kind === 'command') {
				return choice.command.trim() ? 'your command' : undefined;
			}
			if (choice.kind === 'named') return choice.name;
			return store.setters().find((setter) => setter.found)?.name;
		}),
		/**
		 * The picture on the desktop now — the one whose colours the show's
		 * groups are playing. `undefined` before the first rotation, or when
		 * it has since been taken out of the playlist.
		 */
		playing: computed(() => {
			const { playing, playlist } = store.show();
			return playing && playlist.includes(playing) ? playing : undefined;
		}),
		/** Everything in the bank the playlist has not taken. */
		available: computed(() => unplayed(store.show().playlist, store.bank())),
	})),

	withComputed((store) => {
		/**
		 * The picture the panel is about: the first of the show that is still
		 * there. A missing entry is skipped rather than shown — a palette
		 * cannot be read from a drive that is unplugged.
		 */
		const chosen = computed(
			() => store.entries().find((entry) => entry.state === 'present')?.path,
		);
		return {
			chosen,
			/** Its colours, or none until they arrive. */
			chosenPalette: computed(() => {
				const path = chosen();
				return path ? (store.palettes()[path] ?? []) : [];
			}),
		};
	}),

	withMethods((store, backendApi = inject(BackendApi)) => {
		/** Send the arrangement and keep what was sent. */
		async function save(show: Slideshow): Promise<void> {
			patchState(store, { show });
			try {
				await backendApi.invoke('set_slideshow', { show });
			} catch (error) {
				// Kept in the interface anyway: the reader arranged something,
				// and snapping it back would look like the click was ignored.
				// The next read says what the backend really holds.
				console.warn('[synapse] the slideshow could not be saved', error);
			}
		}

		return {
			/** Read everything the page needs, in one go. */
			async load(): Promise<void> {
				const [show, setters, fits, cache] = await Promise.allSettled([
					backendApi.invoke('slideshow', {}),
					backendApi.invoke('wallpaper_setters', {}),
					backendApi.invoke('wallpaper_fits', {}),
					backendApi.invoke('wallpaper_cache', {}),
				]);

				// ⚠️ Settled, not awaited together. One refusal must not bury
				// the others — the page can still arrange a playlist on a
				// machine where nothing can set a wallpaper.
				if (show.status === 'fulfilled') {
					// ⚠️ A refused answer must never erase the arrangement.
					// `parsedValue` answers undefined for a shape the contract
					// refuses, and patching that in killed every later read of
					// `show()` — the add-folder button died on a first run whose
					// backend default was out of contract. The warn has already
					// said why; the state keeps what it had.
					const parsed = parsedValue(SlideshowSchema, show.value, 'slideshow');
					if (parsed) {
						patchState(store, { show: parsed });
					}
				}
				if (setters.status === 'fulfilled') {
					patchState(store, {
						setters: parsedList(
							WallpaperSetter,
							setters.value,
							'wallpaper_setters',
						),
					});
				}
				if (fits.status === 'fulfilled') {
					patchState(store, {
						fits: parsedList(string(), fits.value, 'wallpaper_fits'),
					});
				}
				if (cache.status === 'fulfilled') {
					patchState(store, {
						cache: parsedValue(CacheSize, cache.value, 'wallpaper_cache'),
					});
				}

				await this.readBank();
			},

			/** Re-read the folders. Cheap: no image is opened. */
			async readBank(): Promise<void> {
				const folders = store.show().directories;
				if (folders.length === 0) {
					patchState(store, { bank: [] });
					return;
				}

				patchState(store, { reading: true });
				try {
					const bank = parsedList(
						Listed,
						await backendApi.invoke('wallpaper_bank', { folders }),
						'wallpaper_bank',
					);
					patchState(store, { bank });
				} catch (error) {
					console.warn('[synapse] the folders could not be read', error);
					patchState(store, { bank: [] });
				} finally {
					patchState(store, { reading: false });
				}
			},

			/**
			 * Ask for a folder and add it to the bank.
			 *
			 * ⚠️ The native picker, which only exists under Tauri. A browser
			 * cannot open a directory chooser, and that is deliberate security
			 * rather than a gap to design around — the page has to be usable
			 * without one.
			 */
			async addFolder(): Promise<void> {
				const folder = await backendApi.invoke('choose_wallpaper_folder', {});
				if (!folder) return; // Dismissed, which is not a failure.

				const show = store.show();
				if (show.directories.includes(folder)) return;

				await save({ ...show, directories: [...show.directories, folder] });
				await this.readBank();
			},

			async removeFolder(folder: string): Promise<void> {
				const show = store.show();
				await save({
					...show,
					directories: show.directories.filter((each) => each !== folder),
				});
				await this.readBank();
			},

			/**
			 * Fill the grid in, one picture at a time.
			 *
			 * ⚠️ **Sequential on purpose.** Two hundred `invoke`s fired at once is
			 * two hundred image decodes competing for the same thread pool: the
			 * first tile then arrives no sooner than the last, and the grid stays
			 * empty for the whole of it. One at a time is slower in total and much
			 * faster to *look* at, which is the only measure that matters here.
			 *
			 * Cheap on a second visit — the backend caches the thumbnails, and the
			 * ones already held are skipped without a call.
			 */
			async warm(paths: string[]): Promise<void> {
				for (const path of paths) {
					await this.thumbnail(path);
				}
			},

			/**
			 * The thumbnail for one image, fetched once.
			 *
			 * Returns immediately when it is already held; otherwise asks and
			 * fills it in. A tile calls this when it first appears.
			 */
			async thumbnail(path: string): Promise<void> {
				if (store.thumbnails()[path]) return;
				try {
					const uri = await backendApi.invoke('wallpaper_thumbnail', { path });
					patchState(store, {
						thumbnails: { ...store.thumbnails(), [path]: uri },
					});
				} catch (error) {
					// One unreadable picture must not empty the grid. The tile
					// shows its name and no image, which is the truth.
					console.warn(`[synapse] no thumbnail for ${path}`, error);
				}
			},

			/**
			 * The colours of one image, fetched once. Called for every picture
			 * of the show; a picture already decoded is not asked again.
			 */
			async palette(path: string): Promise<void> {
				if (store.palettes()[path]) return;
				try {
					const colours = parsedList(
						string(),
						await backendApi.invoke('wallpaper_palette', { path }),
						'wallpaper_palette',
					);
					patchState(store, {
						palettes: { ...store.palettes(), [path]: colours },
					});
				} catch (error) {
					console.warn(`[synapse] no palette for ${path}`, error);
				}
			},

			setBankPage(index: number): void {
				patchState(store, { bankPageIndex: index });
			},

			setBankPageSize(size: number | undefined): void {
				patchState(store, { bankPageSize: size });
			},

			toggleOptions(): void {
				patchState(store, { optionsOpen: !store.optionsOpen() });
			},

			/** Change part of the arrangement. */
			async patch(part: Partial<Slideshow>): Promise<void> {
				await save({ ...store.show(), ...part });
			},

			async addToPlaylist(path: string): Promise<void> {
				const show = store.show();
				if (show.playlist.includes(path)) return;
				await save({ ...show, playlist: [...show.playlist, path] });
			},

			async removeFromPlaylist(path: string): Promise<void> {
				const show = store.show();
				await save({
					...show,
					playlist: show.playlist.filter((each) => each !== path),
				});
			},

			/** Move an entry, which is what the drag lands on. */
			async reorder(from: number, to: number): Promise<void> {
				const playlist = [...store.show().playlist];
				const [moved] = playlist.splice(from, 1);
				if (moved === undefined) return;
				playlist.splice(to, 0, moved);
				await save({ ...store.show(), playlist });
			},

			/** Put the chosen image on the desktop now, without waiting. */
			async showNow(): Promise<void> {
				const path = store.chosen();
				if (!path) return;

				patchState(store, { lastSet: undefined });
				try {
					const answer = await backendApi.invoke('set_wallpaper', {
						path,
						fit: store.show().fit,
					});
					// ⚠️ Parsed, like anything crossing the boundary (§6). The
					// command resolving means the wallpaper *was* set; only the
					// name of what did it can be unreadable, and saying nothing
					// happened would then be the one wrong answer.
					const named = safeParse(string(), answer);
					patchState(store, {
						lastSet: {
							setter: named.success ? named.output : 'an unnamed setter',
						},
					});
				} catch (error) {
					patchState(store, {
						lastSet: { problem: (error as Error)?.message ?? String(error) },
					});
				}
			},

			/**
			 * Choose how the wallpaper is set. Saved with the show, because the
			 * rotation reads it with no window open; the fits follow, since
			 * another tool honours other modes.
			 */
			async setSetter(setter: SetterChoice): Promise<void> {
				// ⚠️ The show as the backend holds it, not as this store does:
				// the settings page can be used before the store has loaded,
				// and saving its empty show would wipe the real arrangement.
				const held = parsedValue(
					SlideshowSchema,
					await backendApi.invoke('slideshow', {}),
					'slideshow',
				);
				if (!held) return;
				await save({ ...held, setter });
				try {
					patchState(store, {
						fits: parsedList(
							string(),
							await backendApi.invoke('wallpaper_fits', {}),
							'wallpaper_fits',
						),
					});
				} catch (error) {
					console.warn('[synapse] could not read the fits', error);
				}
			},

			/**
			 * A press of the transport. The backend moves the show, sets the
			 * desktop and lights the followers; this takes where it landed.
			 * Only the position: as with a rotation, the arrangement is the
			 * window's, and an edit on its way must not be overwritten.
			 */
			async step(step: SlideshowStep): Promise<void> {
				try {
					const held = parsedValue(
						SlideshowSchema,
						await backendApi.invoke('step_slideshow', { step }),
						'step_slideshow',
					);
					if (!held) return;
					patchState(store, (state) => ({
						show: {
							...state.show,
							playing: held.playing,
							lastWallpaper: held.lastWallpaper,
						},
					}));
				} catch (error) {
					console.warn('[synapse] the show could not move', error);
				}
			},

			/**
			 * Re-read who follows the show. A group given other colours stops
			 * following — the backend's rule — and the window has to see it in
			 * both modes, event or not.
			 */
			async refreshFollowers(): Promise<void> {
				try {
					const held = parsedValue(
						SlideshowSchema,
						await backendApi.invoke('slideshow', {}),
						'slideshow',
					);
					if (held) {
						patchState(store, (state) => ({
							show: { ...state.show, targets: held.targets },
						}));
					}
				} catch (error) {
					console.warn('[synapse] could not re-read the show', error);
				}
			},

			async clearCache(): Promise<void> {
				await backendApi.invoke('clear_wallpaper_cache', {});
				patchState(store, { cache: { bytes: 0, files: 0 }, thumbnails: {} });
			},
		};
	}),

	// The panel follows the head of the show: whenever it changes — a
	// reorder, an add to an empty show, the first entry taken out — its
	// colours are fetched. `untracked` because the fetch patches the store,
	// and a load must not re-run itself.
	withHooks({
		onInit(store, backendApi = inject(BackendApi)) {
			// The rotation runs in the backend with no window needed; this is
			// how the window hears where it got to. Only the position is taken:
			// the arrangement is the window's to edit, and an edit on its way
			// must not be overwritten by the backend's older copy.
			void backendApi.listen('slideshow_changed', (show) => {
				const parsed = parsedValue(SlideshowSchema, show, 'slideshow_changed');
				if (!parsed) return;
				patchState(store, (state) => ({
					show: {
						...state.show,
						playing: parsed.playing,
						lastWallpaper: parsed.lastWallpaper,
						// Who follows is the backend's to change too: a group
						// given other colours stops following.
						targets: parsed.targets,
					},
				}));
			});

			// Every picture of the show, each row showing its colours — not just
			// the head's. In order and one at a time, like the thumbnails: a
			// decode each, and the head (the one the panel is about) first.
			effect(() => {
				const paths = store
					.entries()
					.filter((entry) => entry.state === 'present')
					.map((entry) => entry.path);
				untracked(async () => {
					for (const path of paths) await store.palette(path);
				});
			});
		},
	}),
);
export type WallpapersStore = InstanceType<typeof WallpapersStore>;
