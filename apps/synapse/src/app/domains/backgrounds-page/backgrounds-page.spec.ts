import { TestBed } from '@angular/core/testing';
import {
	mockGroups,
	mockSlideshow,
	mockWallpapers,
	provideBackendApi,
	unusedCommands,
	withMock,
} from '@synapse-copycat/backend-api';
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from '@testing-library/angular';
import { ApplicationStore } from '../../core/stores/application-store';
import { WallpapersStore } from '../../core/stores/wallpapers-store';
import { BackgroundsPage } from './backgrounds-page';

const FOLDER = '/home/you/Pictures/Wallpapers';
const HARBOUR = `${FOLDER}/harbour-at-dusk.jpg`;
const PINE = `${FOLDER}/pine-slope.jpg`;

type Setup = {
	setters?: { name: string; program: string }[];
	/** What the backend already holds, as a first run would not. */
	show?: Parameters<typeof mockSlideshow>[0];
	/** How many pictures the folder holds, when the four samples are too few. */
	pictures?: number;
};

/**
 * The folder is already in the bank unless a test says otherwise — most of
 * these are about arranging what is there, and clicking through the picker
 * first would only repeat one assertion in every one of them.
 */
const setup = async ({
	setters = [{ name: 'swww', program: 'swww' }],
	show = {},
	pictures,
}: Setup = {}) => {
	const held = { directories: [FOLDER], ...show };
	const rendered = await render(BackgroundsPage, {
		providers: [
			provideBackendApi(
				withMock({
					...unusedCommands(),
					// One group, so the page has something to point the show at.
					// `mockGroups` puts every participant in a single group
					// called "All devices", the way a first run does.
					...mockGroups(['razer-mouse-1']),
					...mockWallpapers(setters),
					...mockSlideshow(held),
					// A large folder, named so tiles can be told apart.
					...(pictures === undefined
						? {}
						: {
								wallpaper_bank: () =>
									Array.from({ length: pictures }, (_, i) => ({
										path: `${FOLDER}/picture-${i + 1}.jpg`,
										name: `Picture ${i + 1}`,
									})),
								wallpaper_thumbnail: () => '',
							}),
				}),
			),
		],
	});

	const store = TestBed.inject(ApplicationStore);

	// ⚠️ The page does not fetch the groups — a resolver does, in the real
	// route (§5: components read, routes populate). Standing in for it here is
	// what makes the groups following the show testable at all.
	await store.getGroups();
	rendered.fixture.detectChanges();

	// The stores are handles worth having: an assertion on the arrangement is
	// clearer read off the store than scraped back out of the DOM.
	return { ...rendered, store, library: TestBed.inject(WallpapersStore) };
};

/**
 * Wait for the bank to have been read and its tiles rendered.
 *
 * `getAllByText`, because a picture already in the show appears twice — once in
 * the bank and once in the playlist. That duplication is the feature, not an
 * accident of the markup.
 */
const bankShown = async (fixture: { detectChanges: () => void }) => {
	await waitFor(() => {
		fixture.detectChanges();
		expect(screen.getAllByText('Harbour at dusk')[0]).toBeVisible();
	});
};

/**
 * The rotation's settings live behind the page's own Options button, closed
 * by default — opened here the way a reader would.
 */
const openOptions = async (fixture: { detectChanges: () => void }) => {
	screen.getByRole('button', { name: 'Options' }).click();
	await waitFor(() => {
		fixture.detectChanges();
		expect(
			screen.getByRole('region', { name: 'Background options' }),
		).toBeVisible();
	});
};

describe('BackgroundsPage', () => {
	it('shows each picture of the show with its colours, on its own row', async () => {
		const { fixture } = await setup({ show: { playlist: [HARBOUR, PINE] } });

		// Not just the head's: every row carries its palette, so the show reads
		// as a sequence of moods.
		await waitFor(() => {
			fixture.detectChanges();
			expect(screen.getAllByRole('img', { name: / colours$/ })).toHaveLength(2);
		});
	});

	it('moves the show with its transport, and plays it', async () => {
		const { fixture } = await setup({
			show: { playlist: [HARBOUR, PINE], playing: HARBOUR },
		});
		const player = within(screen.getByRole('group', { name: 'Play the show' }));
		const current = () =>
			document.querySelector('[aria-current="true"]')?.textContent ?? '';

		await waitFor(() => expect(current()).toMatch(/Harbour/i));

		fireEvent.click(player.getByRole('button', { name: 'Next' }));
		await waitFor(() => {
			fixture.detectChanges();
			expect(current()).toMatch(/Pine/i);
		});

		fireEvent.click(player.getByRole('button', { name: 'First' }));
		await waitFor(() => {
			fixture.detectChanges();
			expect(current()).toMatch(/Harbour/i);
		});

		// Play is "Rotate the show": the same state, saved with the show.
		fireEvent.click(player.getByRole('button', { name: 'Play' }));
		await waitFor(() => {
			fixture.detectChanges();
			expect(
				player
					.getByRole('button', { name: 'Play' })
					.getAttribute('aria-pressed'),
			).toBe('true');
		});
	});

	it('cannot play an empty show', async () => {
		await setup();
		const player = within(screen.getByRole('group', { name: 'Play the show' }));
		for (const button of player.getAllByRole('button')) {
			expect((button as HTMLButtonElement).disabled).toBe(true);
		}
	});

	it('fetches the thumbnails of the show, which no page of the bank holds', async () => {
		// The bank hides what the show took, so warming the visible shelf alone
		// left every show entry without its picture after a reload.
		const { fixture, library } = await setup({
			show: { playlist: [HARBOUR, PINE] },
		});

		await waitFor(() => {
			fixture.detectChanges();
			expect(library.thumbnails()[HARBOUR]).toBeTruthy();
			expect(library.thumbnails()[PINE]).toBeTruthy();
		});
	});

	it('keeps the configuration behind its own Options button', async () => {
		// Closed, the page is the bank, the show, the picture at its head and
		// the groups it feeds — the settings are looked for, not looked at.
		const { fixture } = await setup({ show: { playlist: [HARBOUR] } });
		await bankShown(fixture);

		const toggle = screen.getByRole('button', { name: 'Options' });
		expect(toggle).toHaveAttribute('aria-expanded', 'false');
		expect(screen.queryByRole('heading', { name: 'When it plays' })).toBeNull();
		for (const kept of ['The bank', 'The show']) {
			expect(screen.getByRole('heading', { name: kept })).toBeVisible();
		}
		// Who follows the show sits on the show's own line, not in a panel.
		expect(screen.getByRole('group', { name: 'Lights follow' })).toBeVisible();
		expect(
			screen.queryByRole('heading', { name: /Which groups follow/ }),
		).toBeNull();

		await openOptions(fixture);

		expect(
			screen.getByRole('button', { name: 'Hide options' }),
		).toHaveAttribute('aria-expanded', 'true');
		for (const option of [
			'When it plays',
			'On battery',
			'Thumbnails kept',
			'What this machine has',
		]) {
			expect(screen.getByRole('heading', { name: option })).toBeVisible();
		}
	});

	it('is titled, and says why there is no picker in a browser', async () => {
		await setup({ show: { directories: [] } });

		expect(
			screen.getByRole('heading', { name: 'Background manager' }),
		).toBeVisible();
		expect(screen.getByRole('button', { name: 'Add a folder…' })).toBeVisible();
		expect(screen.getByText(/No folder yet/)).toBeVisible();
	});

	it('adds a folder and lists what is in it', async () => {
		const { fixture } = await setup({ show: { directories: [] } });

		screen.getByRole('button', { name: 'Add a folder…' }).click();
		await bankShown(fixture);

		expect(screen.getByText(FOLDER)).toBeVisible();
		expect(screen.getByText('Neon alley')).toBeVisible();
	});

	it('fetches each thumbnail separately, not with the listing', async () => {
		// ⚠️ The point of the split. A listing that carried its thumbnails was
		// seven megabytes for two hundred pictures; the tiles now arrive one by
		// one, and the grid is on screen before any of them.
		const { fixture } = await setup();
		await bankShown(fixture);

		await waitFor(() => {
			fixture.detectChanges();
			expect(
				fixture.nativeElement.querySelectorAll('.wallpaper-bank__tile img'),
			).toHaveLength(4);
		});
	});

	it('adds a picture to the show, which takes it off the shelf', async () => {
		const { fixture, library } = await setup();
		await bankShown(fixture);

		screen.getAllByRole('button', { name: 'Add to the show' })[0]?.click();

		await waitFor(() => {
			fixture.detectChanges();
			expect(library.show().playlist).toEqual([HARBOUR]);
		});
		// The picture now lives in the show, not on the shelf: no tile offers
		// it again, and nothing stays behind greyed out to say why.
		expect(
			screen.getAllByRole('button', { name: 'Add to the show' }),
		).toHaveLength(3);
		expect(screen.queryByRole('button', { name: 'In the show' })).toBeNull();
	});

	it('puts a picture back on the shelf when it leaves the show', async () => {
		// `available` is computed, nothing is moved — taking the picture out
		// of the show is enough for its tile to return.
		const { fixture, library } = await setup({ show: { playlist: [PINE] } });
		await bankShown(fixture);
		expect(
			screen.getAllByRole('button', { name: 'Add to the show' }),
		).toHaveLength(3);

		screen.getByRole('button', { name: /out of the show$/ }).click();

		await waitFor(() => {
			fixture.detectChanges();
			expect(library.show().playlist).toEqual([]);
			expect(
				screen.getAllByRole('button', { name: 'Add to the show' }),
			).toHaveLength(4);
		});
	});

	it('shows the bank a page at a time', async () => {
		const { fixture } = await setup({ pictures: 45 });
		await waitFor(() => {
			fixture.detectChanges();
			expect(screen.getByText('Picture 1')).toBeVisible();
		});

		// Twenty tiles, not forty-five, and the paginator says where we are.
		expect(
			screen.getAllByRole('button', { name: 'Add to the show' }),
		).toHaveLength(20);
		expect(screen.getByText('1–20 of 45')).toBeVisible();
		expect(screen.queryByText('Picture 21')).toBeNull();

		screen.getByRole('button', { name: 'Last page' }).click();

		await waitFor(() => {
			fixture.detectChanges();
			expect(screen.getByText('Picture 45')).toBeVisible();
		});
		expect(
			screen.getAllByRole('button', { name: 'Add to the show' }),
		).toHaveLength(5);
	});

	it('does not show a paginator over a single page', async () => {
		const { fixture } = await setup();
		await bankShown(fixture);

		expect(screen.queryByRole('navigation', { name: 'Bank pages' })).toBeNull();
	});

	it('keeps the bank and the show as different things', async () => {
		// Twenty photographs in the folder, five in the show. Conflating them is
		// the mistake the shape exists to prevent.
		const { fixture, library } = await setup({ show: { playlist: [PINE] } });
		await bankShown(fixture);

		expect(library.bank()).toHaveLength(4);
		expect(library.entries()).toEqual([
			{ state: 'present', path: PINE, name: 'Pine slope' },
		]);
	});

	it('reorders the show from the keyboard, not only by dragging', async () => {
		// ⚠️ The CDK has no keyboard equivalent for dragging and neither does
		// the platform, so an order reachable only by pointer is not reachable
		// at all for some readers. The grip takes ← and →; the drag is the
		// shortcut.
		const { fixture, library } = await setup({
			show: { playlist: [HARBOUR, PINE] },
		});
		await bankShown(fixture);

		fireEvent.keyDown(
			screen.getByRole('button', { name: /^Move Harbour at dusk/ }),
			{ key: 'ArrowRight' },
		);

		await waitFor(() => {
			fixture.detectChanges();
			expect(library.show().playlist).toEqual([PINE, HARBOUR]);
		});
	});

	it('shows a picture that is no longer there as missing, and keeps it', async () => {
		// An unplugged drive is not the same event as a picture taken out of the
		// list. Dropping the first silently would lose an arrangement nobody
		// changed.
		const { fixture, library } = await setup({
			show: { playlist: [`${FOLDER}/gone.jpg`] },
		});
		await bankShown(fixture);

		expect(screen.getByText(/not there right now/i)).toBeVisible();
		expect(library.show().playlist).toHaveLength(1);
	});

	it('remembers the timer, the order and the fit', async () => {
		const { fixture, library } = await setup({
			show: { everyMinutes: 45, order: 'shuffle', fit: 'contain' },
		});
		await openOptions(fixture);
		await bankShown(fixture);

		expect(screen.getByText('Change every 45 minutes')).toBeVisible();
		expect(screen.getByRole('combobox', { name: 'Order' })).toHaveValue(
			'shuffle',
		);
		expect(library.show().fit).toBe('contain');
	});

	it('only offers the fits the tool here can honour', async () => {
		// hyprpaper has no fit argument at all. Offering one it ignores is a
		// silent no-op, which is the failure this application keeps finding.
		const { fixture } = await setup({ setters: [] });
		await openOptions(fixture);
		await bankShown(fixture);

		expect(screen.getByText(/no fit setting to give/)).toBeVisible();
	});

	it('points the show at a group, and says it is pointed there', async () => {
		const { fixture, library } = await setup();
		await bankShown(fixture);

		// On the show's line, among the groups that follow it.
		within(screen.getByRole('group', { name: 'Lights follow' }))
			.getByRole('button', { name: 'All devices' })
			.click();

		await waitFor(() => {
			fixture.detectChanges();
			expect(library.show().targets).toEqual([0]);
		});
		expect(screen.getByRole('button', { name: 'All devices' })).toHaveAttribute(
			'aria-pressed',
			'true',
		);
	});

	it('offers both battery thresholds, and the second carries a level', async () => {
		const { fixture } = await setup();
		await openOptions(fixture);
		await bankShown(fixture);

		expect(
			screen.getByRole('switch', { name: /Hold the rotation while unplugged/ }),
		).toBeChecked();
		expect(screen.getByText('Stop below 20%')).toBeVisible();
	});

	it('drops the level when the lighting is never to be stopped', async () => {
		const { fixture, library } = await setup();
		await openOptions(fixture);
		await bankShown(fixture);

		screen
			.getByRole('switch', {
				name: /Stop the lighting when the charge gets low/,
			})
			.click();

		await waitFor(() => {
			fixture.detectChanges();
			expect(library.show().onBattery.stopEngineBelow).toBeNull();
		});
		expect(screen.queryByText(/Stop below/)).not.toBeInTheDocument();
	});

	it('previews the first picture of the show as an ambience', async () => {
		const { fixture } = await setup({ show: { playlist: [HARBOUR] } });
		await bankShown(fixture);

		await waitFor(() => {
			fixture.detectChanges();
			expect(
				screen.getByRole('img', { name: 'Harbour at dusk as an ambience' }),
			).toBeVisible();
		});
	});

	it('moves the panel to the new first picture when the show is reordered', async () => {
		// The panel is about the head of the show, not a picture clicked once:
		// putting another picture first is what changes it.
		const { fixture } = await setup({ show: { playlist: [HARBOUR, PINE] } });
		await bankShown(fixture);
		await waitFor(() => {
			fixture.detectChanges();
			expect(
				screen.getByRole('img', { name: 'Harbour at dusk as an ambience' }),
			).toBeVisible();
		});

		fireEvent.keyDown(
			screen.getByRole('button', { name: /^Move Harbour at dusk/ }),
			{ key: 'ArrowRight' },
		);

		await waitFor(() => {
			fixture.detectChanges();
			expect(
				screen.getByRole('img', { name: 'Pine slope as an ambience' }),
			).toBeVisible();
		});
	});

	it('says which setter put it on the desktop', async () => {
		const { fixture } = await setup({ show: { playlist: [HARBOUR] } });
		await bankShown(fixture);
		fixture.detectChanges();

		screen.getByRole('button', { name: 'Put it on the desktop now' }).click();

		await waitFor(() => {
			fixture.detectChanges();
			expect(screen.getByText(/Set with swww/)).toBeVisible();
		});
	});

	it('says so when nothing here can set a wallpaper', async () => {
		// ⚠️ A real situation, not a failure to look — a desktop none of the
		// adapters know. A control that silently does nothing would be the one
		// thing this page exists not to be.
		const { fixture } = await setup({
			setters: [],
			show: { playlist: [HARBOUR] },
		});
		await bankShown(fixture);
		fixture.detectChanges();

		expect(screen.getByText(/Nothing here can set a wallpaper/)).toBeVisible();
		expect(
			screen.queryByRole('button', { name: 'Put it on the desktop now' }),
		).not.toBeInTheDocument();
	});

	it('names what each desktop needs, rather than promising one control', async () => {
		// The reason nothing is wired is that there is no common way in, and a
		// page claiming otherwise would be the wrong kind of empty.
		const { fixture } = await setup();
		await openOptions(fixture);

		for (const desktop of [
			'GNOME',
			'KDE Plasma',
			'XFCE',
			'Cinnamon, MATE',
			'LXQt, sway',
			'DankMaterialShell',
			'awww (swww), hyprpaper, feh',
			'Anything else',
		]) {
			expect(screen.getByText(desktop)).toBeVisible();
		}
	});

	it('says when the desktop did not follow the show, and where to fix it', async () => {
		await setup({
			show: {
				lastWallpaper: { setter: null, problem: 'no wallpaper setter found' },
			},
		});

		const status = await screen.findByText(/The desktop did not change/);
		expect(status.textContent).toContain('no wallpaper setter found');
		expect(
			screen.getByRole('link', { name: 'Choose how it is set.' }),
		).toHaveAttribute('href', '/settings');
	});

	it('says what set the desktop when it followed', async () => {
		await setup({
			show: { lastWallpaper: { setter: 'DankMaterialShell', problem: null } },
		});

		expect(
			await screen.findByText(
				/The desktop follows the show — last set with DankMaterialShell/,
			),
		).toBeTruthy();
	});
});
