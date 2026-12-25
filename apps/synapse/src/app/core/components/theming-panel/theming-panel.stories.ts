import type { Meta, StoryObj } from '@storybook/angular';
import {
	benchTheming,
	browserTheming,
	themingDecision,
} from '@synapse-copycat/backend-api';
import { expect, within } from 'storybook/test';
import { ThemingPanel } from './theming-panel';

const meta: Meta<ThemingPanel> = {
	// No .mdx beside this one, so Storybook generates the docs page.
	tags: ['autodocs'],
	component: ThemingPanel,
	title: 'Synapse application / Components / theming panel',
};
export default meta;

type Story = StoryObj<ThemingPanel>;

const notKde = { claims: false, reason: 'the desktop is not KDE Plasma' };
const noDms = { claims: false, reason: 'DankMaterialShell does not run' };

/** The bench: DankMaterialShell in its dynamic theme does the whole job. */
export const DelegatedToDms: Story = {
	args: { decision: benchTheming('Hyprland') },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(
				'DankMaterialShell makes the colours follow the wallpaper',
			),
		).toBeVisible();
		const steps = within(
			canvas.getByRole('list', { name: 'Strategies, in the order asked' }),
		).getAllByRole('listitem');
		await expect(steps).toHaveLength(7);
		await expect(steps[0]).toHaveAttribute('aria-current', 'step');
	},
};

/** A fixed DMS theme: matugen would claim too, and is kept off DMS's files. */
export const DmsFixedTheme: Story = {
	args: {
		decision: themingDecision(
			{
				os: { id: 'arch', name: 'Arch Linux' },
				session: { desktop: 'niri', kind: 'wayland' },
				dms: { theme: 'joziCityNights' },
				kdeAccentFromWallpaper: null,
				gsettings: false,
				matugen: { configured: true },
			},
			{
				dmsDynamic: {
					claims: false,
					reason: 'DankMaterialShell runs, with a fixed theme (joziCityNights)',
				},
				dmsFixed: {
					claims: true,
					reason:
						"DankMaterialShell owns the desktop's colours, with a fixed theme (joziCityNights)",
				},
				kdeWallpaperAccent: notKde,
				kdeFixedAccent: notKde,
				gnomeAccent: { claims: false, reason: 'the desktop is not GNOME' },
				matugen: {
					claims: true,
					reason:
						'matugen is installed with templates, and nobody else owns the colours',
				},
			},
			{
				mode: 'advise',
				advice:
					"Choose the dynamic theme in DankMaterialShell's settings (Theme & Colours) — it then follows every wallpaper Synapse sets",
			},
		),
	},
};

/** A bare compositor with matugen and templates: Synapse would drive it. */
export const DrivesMatugen: Story = {
	args: {
		decision: themingDecision(
			{
				os: { id: 'fedora', name: 'Fedora Linux 41' },
				session: { desktop: 'sway', kind: 'wayland' },
				dms: null,
				kdeAccentFromWallpaper: null,
				gsettings: true,
				matugen: { configured: true },
			},
			{
				dmsDynamic: noDms,
				dmsFixed: noDms,
				kdeWallpaperAccent: notKde,
				kdeFixedAccent: notKde,
				gnomeAccent: { claims: false, reason: 'the desktop is not GNOME' },
				matugen: {
					claims: true,
					reason:
						'matugen is installed with templates, and nobody else owns the colours',
				},
			},
			{ mode: 'drive', tool: 'matugen image <wallpaper>' },
		),
	},
};

/** In a browser: nothing to look at, so the fallback, saying why. */
export const Browser: Story = {
	args: { decision: browserTheming() },
};

/** Before the answer arrives. */
export const NotKnownYet: Story = {
	args: { decision: undefined },
};
