import type { Meta, StoryObj } from '@storybook/angular';
import { MachinePanel } from './machine-panel';

const meta: Meta<MachinePanel> = {
	// No .mdx beside this one, so Storybook generates the docs page.
	tags: ['autodocs'],
	component: MachinePanel,
	title: 'Synapse application / Components / machine panel',
};
export default meta;

type Story = StoryObj<MachinePanel>;

/** The bench: niri on Wayland, the daemon answering, one strip found. */
export const Running: Story = {
	args: {
		machine: {
			desktop: { desktop: 'niri', kind: 'wayland' },
			openrazer: { state: 'running', version: '3.12.4', devices: 3 },
		},
		twinkly: { enabled: true, found: 1 },
		displays: {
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
				{
					name: 'LVDS-1',
					model: 'Samsung Display Corp. 0x4C48',
					enabled: false,
					mode: null,
				},
			],
		},
	},
};

/** No daemon: the reason, as the backend gave it, is the diagnosis. */
export const NoDaemon: Story = {
	args: {
		machine: {
			desktop: { desktop: 'GNOME', kind: 'x11' },
			openrazer: {
				state: 'unavailable',
				reason:
					'The OpenRazer daemon is unavailable: org.freedesktop.DBus.Error.ServiceUnknown',
			},
		},
		twinkly: { enabled: false, found: 0 },
		// GNOME is not asked yet: the page says so, and offers the choice.
		displays: { state: 'unknown', desktop: 'GNOME' },
	},
};
