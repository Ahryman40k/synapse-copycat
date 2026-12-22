import type { Displays, Machine } from '@synapse-copycat/backend-api';
import { fireEvent, render, screen, within } from '@testing-library/angular';
import { MachinePanel } from './machine-panel';

/** What the bench reports: niri on Wayland, the daemon up with three devices. */
const BENCH: Machine = {
	desktop: { desktop: 'niri', kind: 'wayland' },
	openrazer: { state: 'running', version: '3.12.4', devices: 3 },
};

/** The bench's screens: the 32:9 Samsung on, the laptop panel off. */
const SCREENS: Displays = {
	state: 'listed',
	compositor: 'niri',
	chosen: false,
	displays: [
		{
			name: 'HDMI-A-2',
			model: 'Samsung Electric Company C49RG9x',
			enabled: true,
			mode: { width: 5120, height: 1440, refresh: 29.978, scale: 1 },
		},
		{ name: 'LVDS-1', model: null, enabled: false, mode: null },
	],
};

const setup = (inputs: Record<string, unknown> = {}) =>
	render(MachinePanel, { inputs: { machine: BENCH, ...inputs } });

/** The state written against a term — how a reader takes a <dl> in. */
const stateOf = (term: string) =>
	screen
		.getByText(term)
		.closest('div')
		?.querySelector('dd')
		?.textContent?.trim();

describe('MachinePanel', () => {
	it('says presses are read only while a group reacts', async () => {
		await setup({ input: { state: 'idle', devices: [] } });

		expect(stateOf('Key presses')).toBe(
			'Not read — only while a group that reacts is running',
		);
	});

	it('counts the devices whose presses are read', async () => {
		await setup({
			input: {
				state: 'reading',
				devices: ['PM1942F07305053', '352006H13252288'],
			},
		});

		expect(stateOf('Key presses')).toBe(
			'Read from 2 Razer devices, for the groups that react',
		);
	});

	it('gives the command when the input group is missing', async () => {
		await setup({ input: { state: 'denied', devices: [] } });

		expect(stateOf('Key presses')).toContain('sudo usermod -aG input $USER');
	});

	it('says which desktop is running, and on what', async () => {
		await setup();

		expect(stateOf('Desktop')).toBe('niri · Wayland');
	});

	it('names the daemon by its own version, and counts what it sees', async () => {
		await setup();

		expect(stateOf('OpenRazer')).toBe('3.12.4 — 3 devices');
	});

	it('gives the reason when nothing is listening', async () => {
		// "No devices" and "no daemon" look the same on a dashboard; this is
		// the line that tells them apart.
		await setup({
			machine: {
				...BENCH,
				openrazer: { state: 'unavailable', reason: 'no org.razer on the bus' },
			},
		});

		expect(stateOf('OpenRazer')).toBe(
			'Not reachable — no org.razer on the bus',
		);
	});

	it('calls Twinkly built in, and counts what discovery found', async () => {
		await setup({ twinkly: { enabled: true, found: 1 } });

		expect(stateOf('Twinkly')).toBe('Built in — 1 strip found on the network');
	});

	it('says Twinkly is not looked for when its source is off', async () => {
		await setup({ twinkly: { enabled: false, found: 0 } });

		expect(stateOf('Twinkly')).toMatch(/not looked for/);
	});

	it('claims nothing before the report arrives', async () => {
		await setup({ machine: undefined });

		expect(stateOf('Desktop')).toBe('Not known yet');
		expect(stateOf('OpenRazer')).toBe('Not known yet');
	});

	it('says so when the session does not name its desktop', async () => {
		await setup({
			machine: { ...BENCH, desktop: { desktop: null, kind: null } },
		});

		expect(stateOf('Desktop')).toBe('The session does not say');
	});

	it('lists every display, the switched-off one included', async () => {
		await setup({ displays: SCREENS });

		const list = screen.getByRole('list', { name: 'Displays' });
		const [samsung, panel] = within(list).getAllByRole('listitem');
		expect(samsung.textContent).toContain('5120 × 1440 at 29.98 Hz');
		expect(samsung.textContent).toContain('Samsung Electric Company C49RG9x');
		expect(panel.textContent).toContain('LVDS-1');
		expect(panel.textContent).toContain('Switched off');
		expect(stateOf('Displays')).toBe('1 on, 1 off — as niri lists them');
	});

	it('says when the compositor was chosen rather than detected', async () => {
		await setup({ displays: { ...SCREENS, chosen: true } });

		expect(stateOf('Displays')).toMatch(/as niri \(chosen\) lists them/);
	});

	it('names a desktop it cannot ask, and points at the choice', async () => {
		await setup({ displays: { state: 'unknown', desktop: 'GNOME' } });

		expect(stateOf('Displays')).toMatch(/^GNOME cannot be asked yet/);
		expect(screen.queryByRole('list', { name: 'Displays' })).toBeNull();
	});

	it('gives the reason when the compositor does not answer', async () => {
		await setup({
			displays: {
				state: 'failed',
				compositor: 'hyprland',
				chosen: true,
				reason: 'could not run hyprctl: not found',
			},
		});

		expect(stateOf('Displays')).toBe(
			'Hyprland did not answer — could not run hyprctl: not found',
		);
	});

	it('offers to detect or to name the compositor', async () => {
		const compositorChange = vi.fn();
		await render(MachinePanel, {
			inputs: { machine: BENCH, displays: SCREENS, compositor: null },
			on: { compositorChange },
		});

		const select = screen.getByRole('combobox', {
			name: 'Compositor to ask for the displays',
		}) as HTMLSelectElement;
		expect(select.value).toBe('detect');

		fireEvent.change(select, { target: { value: 'sway' } });
		expect(compositorChange).toHaveBeenLastCalledWith('sway');

		fireEvent.change(select, { target: { value: 'detect' } });
		expect(compositorChange).toHaveBeenLastCalledWith(null);
	});
});
