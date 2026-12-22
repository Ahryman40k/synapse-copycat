import type { Meta, StoryObj } from '@storybook/angular';
import { WallpaperSetterPanel } from './wallpaper-setter-panel';

const meta: Meta<WallpaperSetterPanel> = {
	// No .mdx beside this one, so Storybook generates the docs page.
	tags: ['autodocs'],
	component: WallpaperSetterPanel,
	title: 'Synapse application / Components / wallpaper setter panel',
};
export default meta;

type Story = StoryObj<WallpaperSetterPanel>;

const SETTERS = [
	{ name: 'DankMaterialShell', program: 'dms', found: true },
	{ name: 'GNOME', program: 'gsettings', found: false },
	{ name: 'sway', program: 'swaymsg', found: false },
	{ name: 'hyprpaper', program: 'hyprctl', found: false },
];

/** The bench: niri with DankMaterialShell, found and used. */
export const Found: Story = {
	args: { setters: SETTERS, choice: { kind: 'auto' } },
};

/** A desktop no adapter knows: nothing found, the choice is the way out. */
export const NothingFound: Story = {
	args: {
		setters: SETTERS.map((setter) => ({ ...setter, found: false })),
		choice: { kind: 'auto' },
	},
};

/** The reader's own command. */
export const OwnCommand: Story = {
	args: {
		setters: SETTERS,
		choice: { kind: 'command', command: 'mytool --set {path} --mode {fit}' },
	},
};
