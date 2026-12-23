import { TestBed } from '@angular/core/testing';
import {
	ActivatedRoute,
	convertToParamMap,
	provideRouter,
} from '@angular/router';
import {
	BackendApi,
	type GroupStatus,
	mockGroups,
	provideBackendApi,
	still,
	unusedCommands,
	withMock,
} from '@synapse-copycat/backend-api';
import { fireEvent, render, screen, within } from '@testing-library/angular';
import { StudioStore } from '../../core/stores/studio-store';
import { StudioPage } from './studio-page';

const setup = async (query: Record<string, string> = {}) => {
	const view = await render(StudioPage, {
		providers: [
			provideRouter([]),
			provideBackendApi(
				withMock({ ...unusedCommands(), ...mockGroups(['kbd'], '#ff0000') }),
			),
			{
				provide: ActivatedRoute,
				useValue: { snapshot: { queryParamMap: convertToParamMap(query) } },
			},
		],
	});
	await view.fixture.whenStable();
	const settle = () => view.fixture.whenStable();
	const user = {
		click: async (element: HTMLElement) => {
			fireEvent.click(element);
			await settle();
		},
		type: async (element: HTMLElement, value: string) => {
			fireEvent.input(element, { target: { value } });
			await settle();
		},
		choose: async (element: HTMLElement, value: string) => {
			fireEvent.change(element, { target: { value } });
			await settle();
		},
		key: async (element: HTMLElement, key: string) => {
			fireEvent.keyDown(element, { key });
			await settle();
		},
	};
	return { user, view };
};

const layerNames = () =>
	within(screen.getByRole('list', { name: 'layers, top first' }))
		.getAllByRole('listitem')
		.map((item) =>
			item.querySelector('.stack-list__name')?.textContent?.trim(),
		);

describe('StudioPage', () => {
	it('is titled, and previews what is being built', async () => {
		await setup();

		expect(
			screen.getByRole('heading', { name: 'Effect studio' }),
		).toBeVisible();
		expect(
			screen.getByRole('img', { name: 'The composition being built' }),
		).toBeVisible();
		expect(
			screen.getByRole('combobox', { name: 'Colour source' }),
		).toBeVisible();
	});

	it('lists the layers top first, and a new one goes on top, selected', async () => {
		const { user } = await setup();
		expect(layerNames()).toEqual(['Ambience']);

		await user.click(screen.getByRole('button', { name: '+ Layer' }));

		expect(layerNames()).toEqual(['Layer 2', 'Ambience']);
		expect(screen.getByRole('button', { name: 'Layer 2' })).toHaveAttribute(
			'aria-current',
			'true',
		);
	});

	it('moves a layer from the keyboard, on its grip', async () => {
		const { user } = await setup();
		await user.click(screen.getByRole('button', { name: '+ Layer' }));

		await user.key(
			screen.getByRole('button', { name: /^Move Ambience/ }),
			'ArrowUp',
		);

		expect(layerNames()).toEqual(['Ambience', 'Layer 2']);
	});

	it('hides a layer without removing it', async () => {
		const { user } = await setup();
		const eye = screen.getByRole('button', { name: 'Show Ambience' });
		expect(eye).toHaveAttribute('aria-pressed', 'true');

		await user.click(eye);

		expect(eye).toHaveAttribute('aria-pressed', 'false');
		expect(layerNames()).toEqual(['Ambience']);
	});

	it('stacks effects inside the chosen layer', async () => {
		const { user } = await setup();
		await user.click(screen.getByRole('button', { name: '+ Effect' }));

		expect(
			within(
				screen.getByRole('list', { name: 'effects, top first' }),
			).getAllByRole('listitem'),
		).toHaveLength(2);
		expect(screen.getByRole('heading', { name: 'Effect 2' })).toBeVisible();
	});

	it('saves only with a name, and says it did', async () => {
		const { user } = await setup();
		const save = screen.getByRole('button', { name: 'Save' });
		expect(save).toBeDisabled();

		await user.type(
			screen.getByRole('textbox', { name: 'Name' }),
			'Night desk',
		);
		await user.click(save);

		expect(await screen.findByText('Saved Night desk.')).toBeVisible();
		expect(
			TestBed.inject(StudioStore)
				.library()
				.map((c) => c.name),
		).toEqual(['Night desk']);
	});

	it('gives it to a group, as a copy', async () => {
		const { user, view } = await setup();
		await user.type(
			screen.getByRole('textbox', { name: 'Name' }),
			'Night desk',
		);
		await user.click(screen.getByRole('button', { name: '+ Layer' }));

		await user.choose(
			screen.getByRole('combobox', { name: 'Group to give it to' }),
			'0',
		);
		await user.click(screen.getByRole('button', { name: 'Give' }));

		expect(
			await screen.findByText(/All devices now shows Night desk — a copy/),
		).toBeVisible();
		const groups = (await view.fixture.debugElement.injector
			.get(BackendApi)
			.invoke('groups', {})) as GroupStatus[];
		expect(groups[0]?.group.composition?.layers).toHaveLength(2);
	});

	it('opens what a group shows when asked from its card', async () => {
		await setup({ group: '0' });

		expect(
			await screen.findByText('Opened what All devices shows.'),
		).toBeVisible();
		expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue(
			'All devices',
		);
	});

	it('picks the keys a layer lands on, kept for the shape', async () => {
		const { user, view } = await setup();
		await user.click(screen.getByRole('button', { name: '+ Layer' }));
		await user.click(screen.getByRole('button', { name: 'None' }));
		expect(screen.getByText('0 of 132')).toBeVisible();

		fireEvent.pointerDown(screen.getByRole('gridcell', { name: 'W' }), {
			button: 0,
		});
		fireEvent.pointerUp(window);
		await view.fixture.whenStable();

		expect(screen.getByText('1 of 132')).toBeVisible();
		const layer = TestBed.inject(StudioStore).currentLayer();
		expect(layer?.selection.shapes?.['6x22']).toEqual({
			kind: 'cells',
			cells: [[2, 3]],
		});
		// Every other shape still follows "otherwise" — the whole device.
		expect(layer?.selection.otherwise).toBe(true);
	});

	it('stores everything as "all", not as a list of cells', async () => {
		const { user } = await setup();
		await user.click(screen.getByRole('button', { name: 'All' }));
		expect(
			TestBed.inject(StudioStore).currentLayer()?.selection.shapes?.['6x22'],
		).toEqual({ kind: 'all' });
	});

	it('keeps effects in time: the tempo writes their speeds', async () => {
		const { user, view } = await setup();
		const studio = TestBed.inject(StudioStore);
		studio.setAmbience({
			...still('#00ff00'),
			motion: { type: 'pulse', period: 2000 },
		});
		await view.fixture.whenStable();

		await user.click(screen.getByRole('switch', { name: 'Keep time' }));
		expect(
			screen.getByRole('spinbutton', { name: 'Tempo, beats per minute' }),
		).toHaveValue(120);

		await user.click(
			screen.getByRole('switch', { name: 'In time with the tempo' }),
		);
		// Four beats at 120 bpm: two seconds a breath.
		expect(studio.currentEffect()?.ambience.motion).toEqual({
			type: 'pulse',
			period: 2000,
		});

		fireEvent.change(
			screen.getByRole('spinbutton', { name: 'Tempo, beats per minute' }),
			{ target: { value: '60' } },
		);
		await view.fixture.whenStable();
		expect(studio.currentEffect()?.ambience.motion).toEqual({
			type: 'pulse',
			period: 4000,
		});
	});

	it('lets a speed moved by hand leave the tempo', async () => {
		const { view } = await setup();
		const studio = TestBed.inject(StudioStore);
		studio.setTempo(120);
		studio.setAmbience({
			...still('#00ff00'),
			motion: { type: 'pulse', period: 1000 },
		});
		studio.setBeats(2);
		expect(studio.currentEffect()?.ambience.motion).toEqual({
			type: 'pulse',
			period: 1000,
		});

		studio.setAmbience({
			...still('#00ff00'),
			motion: { type: 'pulse', period: 1700 },
		});
		await view.fixture.whenStable();
		expect(studio.currentEffect()?.beats).toBeNull();
	});
});
