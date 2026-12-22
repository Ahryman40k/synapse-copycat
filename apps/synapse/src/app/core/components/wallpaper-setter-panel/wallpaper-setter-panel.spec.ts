import type {
	SetterChoice,
	WallpaperSetter,
} from '@synapse-copycat/backend-api';
import { fireEvent, render, screen } from '@testing-library/angular';
import { WallpaperSetterPanel } from './wallpaper-setter-panel';

/** The bench: DankMaterialShell found, the others known and absent. */
const SETTERS: WallpaperSetter[] = [
	{ name: 'DankMaterialShell', program: 'dms', found: true },
	{ name: 'GNOME', program: 'gsettings', found: false },
	{ name: 'sway', program: 'swaymsg', found: false },
];

const setup = async (choice: SetterChoice = { kind: 'auto' }) => {
	const choiceChange = vi.fn();
	const rendered = await render(WallpaperSetterPanel, {
		inputs: { setters: SETTERS, choice },
		on: { choiceChange },
	});
	const select = screen.getByRole('combobox', {
		name: 'How the wallpaper is set',
	}) as HTMLSelectElement;
	return { ...rendered, choiceChange, select };
};

describe('WallpaperSetterPanel', () => {
	it('says what finding comes to here', async () => {
		const { select } = await setup();

		expect(select.value).toBe('auto');
		expect(
			screen.getByRole('option', { name: /Find it — DankMaterialShell here/ }),
		).toBeTruthy();
		expect(screen.getByRole('status').textContent).toMatch(
			/DankMaterialShell sets it/,
		);
	});

	it('offers every known tool, and says which are not found here', async () => {
		await setup();

		expect(
			screen.getByRole('option', { name: 'DankMaterialShell' }),
		).toBeTruthy();
		expect(
			screen.getByRole('option', { name: 'sway (not found here)' }),
		).toBeTruthy();
		expect(
			screen.getByRole('option', { name: 'My own command…' }),
		).toBeTruthy();
	});

	it('names a tool when chosen', async () => {
		const { select, choiceChange } = await setup();

		fireEvent.change(select, { target: { value: 'sway' } });
		expect(choiceChange).toHaveBeenLastCalledWith({
			kind: 'named',
			name: 'sway',
		});

		fireEvent.change(select, { target: { value: 'auto' } });
		expect(choiceChange).toHaveBeenLastCalledWith({ kind: 'auto' });
	});

	it('explains a named tool that is not found here', async () => {
		await setup({ kind: 'named', name: 'sway' });

		expect(screen.getByRole('status').textContent).toMatch(
			/sway is not found here.*swaymsg is not installed/,
		);
	});

	it('asks for a command, and saves it only once given', async () => {
		const { select, choiceChange, fixture } = await setup();

		fireEvent.change(select, { target: { value: 'command' } });
		fixture.detectChanges();
		// Nothing to save yet: an empty command would set nothing.
		expect(choiceChange).not.toHaveBeenCalled();

		const field = screen.getByRole('textbox');
		fireEvent.focus(field);
		fireEvent.input(field, { target: { value: '  mytool --set {path}  ' } });
		fireEvent.blur(field);

		expect(choiceChange).toHaveBeenLastCalledWith({
			kind: 'command',
			command: 'mytool --set {path}',
		});
	});

	it('shows the saved command, and what the placeholders mean', async () => {
		await setup({ kind: 'command', command: 'mytool {path} {fit}' });

		expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe(
			'mytool {path} {fit}',
		);
		expect(screen.getByText(/not through a shell/)).toBeTruthy();
		expect(screen.getByRole('status').textContent).toMatch(
			/Your command sets it/,
		);
	});

	it('says so when nothing is found', async () => {
		const choiceChange = vi.fn();
		await render(WallpaperSetterPanel, {
			inputs: {
				setters: SETTERS.map((setter) => ({ ...setter, found: false })),
				choice: { kind: 'auto' },
			},
			on: { choiceChange },
		});

		expect(screen.getByRole('status').textContent).toMatch(
			/Nothing found here can set it/,
		);
	});
});
