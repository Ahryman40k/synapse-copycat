import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
} from '@angular/core';
import type { Machine } from '@synapse-copycat/backend-api';
import { Panel } from '@synapse-copycat/ui';

/** One line of the report: what it is about, and what is true of it. */
type Row = { what: string; state: string; ok: boolean };

/**
 * What is underneath the application: the desktop, the OpenRazer daemon, and
 * the Twinkly support — what Polychromatic shows, so "no devices" can be told
 * apart from "nothing is listening for them".
 *
 * Presentational: it is handed the report and says what it means. The route
 * fetches it (§5), and the Twinkly line comes from what discovery has already
 * found rather than from the backend — Twinkly is a library built into this
 * application, not a program beside it, so there is nothing to ask a machine
 * about it.
 */
@Component({
	selector: 'machine-panel',
	templateUrl: './machine-panel.html',
	styleUrl: './machine-panel.scss',
	imports: [Panel],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MachinePanel {
	/** `undefined` while the report is on its way, or when it was unreadable. */
	readonly machine = input<Machine | undefined>(undefined);

	/** Whether the Twinkly source is switched on, and what it last found. */
	readonly twinkly = input<{ enabled: boolean; found: number }>({
		enabled: true,
		found: 0,
	});

	protected readonly rows = computed<Row[]>(() => {
		const machine = this.machine();
		const twinkly = this.twinkly();
		const strips = `${twinkly.found} ${twinkly.found === 1 ? 'strip' : 'strips'}`;

		return [
			{
				what: 'Desktop',
				...this.#desktop(machine),
			},
			{
				what: 'OpenRazer',
				...this.#openrazer(machine),
			},
			{
				what: 'Twinkly',
				// Built in, so it is never missing — only switched off.
				state: twinkly.enabled
					? `Built in — ${strips} found on the network`
					: 'Built in — not looked for (switched off above)',
				ok: twinkly.enabled,
			},
		];
	});

	#desktop(machine: Machine | undefined): Omit<Row, 'what'> {
		if (!machine) return { state: 'Not known yet', ok: false };
		const { desktop, kind } = machine.desktop;
		if (!desktop) {
			return { state: 'The session does not say', ok: false };
		}
		return {
			state: kind
				? `${desktop} · ${kind === 'x11' ? 'X11' : 'Wayland'}`
				: desktop,
			ok: true,
		};
	}

	#openrazer(machine: Machine | undefined): Omit<Row, 'what'> {
		if (!machine) return { state: 'Not known yet', ok: false };
		const daemon = machine.openrazer;
		if (daemon.state === 'unavailable') {
			// The reason as the backend gave it: it is the diagnosis.
			return { state: `Not reachable — ${daemon.reason}`, ok: false };
		}
		const devices = `${daemon.devices} ${daemon.devices === 1 ? 'device' : 'devices'}`;
		return { state: `${daemon.version} — ${devices}`, ok: true };
	}
}
