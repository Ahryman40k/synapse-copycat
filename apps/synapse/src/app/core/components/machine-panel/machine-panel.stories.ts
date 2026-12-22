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
	},
};
