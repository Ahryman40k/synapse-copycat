import type { Machine } from '@synapse-copycat/backend-api';
import { render, screen } from '@testing-library/angular';
import { MachinePanel } from './machine-panel';

/** What the bench reports: niri on Wayland, the daemon up with three devices. */
const BENCH: Machine = {
	desktop: { desktop: 'niri', kind: 'wayland' },
	openrazer: { state: 'running', version: '3.12.4', devices: 3 },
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
});
