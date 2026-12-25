import {
	benchTheming,
	browserTheming,
	themingDecision,
} from '@synapse-copycat/backend-api';
import { render, screen, within } from '@testing-library/angular';
import { ThemingPanel } from './theming-panel';

const pass = (reason: string) => ({ claims: false, reason });

describe('ThemingPanel', () => {
	it('says who follows the wallpaper when someone else owns the colours', async () => {
		await render(ThemingPanel, { inputs: { decision: benchTheming() } });

		expect(
			screen.getByText(
				'DankMaterialShell makes the colours follow the wallpaper',
			),
		).toBeVisible();
		expect(screen.getByText('Running — theme "dynamic"')).toBeVisible();
		expect(screen.getByText('Installed, no config.toml')).toBeVisible();
	});

	it('lists every strategy in the order asked, and marks the chosen one', async () => {
		await render(ThemingPanel, { inputs: { decision: benchTheming() } });

		const steps = within(
			screen.getByRole('list', { name: 'Strategies, in the order asked' }),
		).getAllByRole('listitem');

		// The order is the algorithm: it is shown as the backend sent it.
		expect(
			steps.map(
				(step) => step.querySelector('.theming-panel__label')?.textContent,
			),
		).toEqual([
			'DankMaterialShell, dynamic theme',
			'DankMaterialShell, fixed theme',
			'Plasma, accent from wallpaper',
			'Plasma, fixed accent',
			'GNOME accent colour',
			'matugen and your templates',
			'Nothing follows',
		]);
		expect(steps[0]).toHaveAttribute('aria-current', 'step');
		expect(within(steps[0]).getByText('Chosen')).toBeVisible();
		// The fallback always claims; after a winner it only would have.
		expect(
			within(steps[6]).getByText('Would claim too — asked later'),
		).toBeVisible();
		expect(within(steps[5]).getByText('Passes')).toBeVisible();
	});

	it('shows the advice when nothing can follow', async () => {
		await render(ThemingPanel, { inputs: { decision: browserTheming() } });

		expect(
			screen.getByText('Nothing makes the colours follow the wallpaper'),
		).toBeVisible();
		expect(
			screen.getByText(
				'Only the desktop application can look at the machine — run it under Tauri',
			),
		).toBeVisible();
	});

	it('names the tool it would drive, and says it does not act yet', async () => {
		const decision = themingDecision(
			{
				os: null,
				session: { desktop: 'sway', kind: 'wayland' },
				dms: null,
				kdeAccentFromWallpaper: null,
				gsettings: false,
				matugen: { configured: true },
			},
			{
				dmsDynamic: pass('DankMaterialShell does not run'),
				dmsFixed: pass('DankMaterialShell does not run'),
				kdeWallpaperAccent: pass('the desktop is not KDE Plasma'),
				kdeFixedAccent: pass('the desktop is not KDE Plasma'),
				gnomeAccent: pass('the desktop is not GNOME'),
				matugen: {
					claims: true,
					reason: 'matugen is installed with templates',
				},
			},
			{ mode: 'drive', tool: 'matugen image <wallpaper>' },
		);
		await render(ThemingPanel, { inputs: { decision } });

		expect(
			screen.getByText(
				'Synapse is to run matugen image <wallpaper> after each wallpaper',
			),
		).toBeVisible();
		expect(screen.getByText(/Decided, not done yet/)).toBeVisible();
	});

	it('says nothing is known before the answer', async () => {
		await render(ThemingPanel, { inputs: { decision: undefined } });

		expect(screen.getByText('Not known yet')).toBeVisible();
		expect(screen.queryByRole('list')).not.toBeInTheDocument();
	});
});
