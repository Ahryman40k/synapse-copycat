import { TestBed } from '@angular/core/testing';
import {
	mockGroups,
	mockSlideshow,
	mockWallpapers,
	provideBackendApi,
	unusedCommands,
	withMock,
} from '@synapse-copycat/backend-api';
import { render, screen, waitFor } from '@testing-library/angular';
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
};

/**
 * The folder is already in the bank unless a test says otherwise — most of
 * these are about arranging what is there, and clicking through the picker
 * first would only repeat one assertion in every one of them.
 */
const setup = async ({
	setters = [{ name: 'swww', program: 'swww' }],
	show = {},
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
				}),
			),
		],
	});

	const store = TestBed.inject(ApplicationStore);

	// ⚠️ The page does not fetch the groups — a resolver does, in the real
	// route (§5: components read, routes populate). Standing in for it here is
	// what makes the "which groups follow" panel testable at all.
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

describe('BackgroundsPage', () => {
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
				fixture.nativeElement.querySelectorAll('.backgrounds-page__tile img'),
			).toHaveLength(4);
		});
	});

	it('adds a picture to the show, and stops offering to add it again', async () => {
		const { fixture, library } = await setup();
		await bankShown(fixture);

		screen.getAllByRole('button', { name: 'Add to the show' })[0]?.click();

		await waitFor(() => {
			fixture.detectChanges();
			expect(library.show().playlist).toEqual([HARBOUR]);
		});
		expect(screen.getByRole('button', { name: 'In the show' })).toBeVisible();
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

	it('reorders the show with the arrows, not only by dragging', async () => {
		// ⚠️ The CDK has no keyboard equivalent for dragging and neither does
		// the platform, so an order reachable only by pointer is not reachable
		// at all for some readers. The arrows are the real control; the drag is
		// the shortcut.
		const { fixture, library } = await setup({
			show: { playlist: [HARBOUR, PINE] },
		});
		await bankShown(fixture);

		screen.getAllByRole('button', { name: 'Move later' })[0]?.click();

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

		expect(screen.getByText(/not there right now/)).toBeVisible();
		expect(library.show().playlist).toHaveLength(1);
	});

	it('remembers the timer, the order and the fit', async () => {
		const { fixture, library } = await setup({
			show: { everyMinutes: 45, order: 'shuffle', fit: 'contain' },
		});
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
		await bankShown(fixture);

		expect(screen.getByText(/no fit setting to give/)).toBeVisible();
	});

	it('points the show at a group, and says it is pointed there', async () => {
		const { fixture, library } = await setup();
		await bankShown(fixture);

		screen.getByRole('button', { name: 'All devices' }).click();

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
		await bankShown(fixture);

		expect(
			screen.getByRole('switch', { name: /Hold the rotation while unplugged/ }),
		).toBeChecked();
		expect(screen.getByText('Stop below 20%')).toBeVisible();
	});

	it('drops the level when the lighting is never to be stopped', async () => {
		const { fixture, library } = await setup();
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

	it('previews a picture as an ambience before anything is applied', async () => {
		const { fixture } = await setup();
		await bankShown(fixture);

		screen.getAllByText('Harbour at dusk')[0]?.click();

		await waitFor(() => {
			fixture.detectChanges();
			expect(
				screen.getByRole('img', { name: 'Harbour at dusk as an ambience' }),
			).toBeVisible();
		});
	});

	it('says which setter put it on the desktop', async () => {
		const { fixture } = await setup();
		await bankShown(fixture);
		screen.getAllByText('Harbour at dusk')[0]?.click();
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
		const { fixture } = await setup({ setters: [] });
		await bankShown(fixture);
		screen.getAllByText('Harbour at dusk')[0]?.click();
		fixture.detectChanges();

		expect(screen.getByText(/Nothing here can set a wallpaper/)).toBeVisible();
		expect(
			screen.queryByRole('button', { name: 'Put it on the desktop now' }),
		).not.toBeInTheDocument();
	});

	it('names what each desktop needs, rather than promising one control', async () => {
		// The reason nothing is wired is that there is no common way in, and a
		// page claiming otherwise would be the wrong kind of empty.
		await setup();

		for (const desktop of [
			'GNOME',
			'KDE Plasma',
			'XFCE',
			'swww, hyprpaper, feh',
		]) {
			expect(screen.getByText(desktop)).toBeVisible();
		}
	});
});
