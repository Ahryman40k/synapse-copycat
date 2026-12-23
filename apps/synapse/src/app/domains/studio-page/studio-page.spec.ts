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
});
