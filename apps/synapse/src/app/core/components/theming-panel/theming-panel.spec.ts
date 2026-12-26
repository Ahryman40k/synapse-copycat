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

	describe('the check after a wallpaper', () => {
		it('says the owner was seen following, and how fast', async () => {
			await render(ThemingPanel, { inputs: { decision: benchTheming() } });

			expect(
				screen.getByText(
					'Seen: DankMaterialShell rewrote its colours 3 s after the last wallpaper.',
				),
			).toBeVisible();
		});

		it('names the tool that bypassed the owner, and the one to choose', async () => {
			const decision = benchTheming('niri', {
				state: 'bypassed',
				owner: 'DankMaterialShell',
				setter: 'swww',
				through: 'DankMaterialShell',
			});
			await render(ThemingPanel, { inputs: { decision } });

			expect(
				screen.getByText(
					'The last wallpaper was set by swww, which DankMaterialShell does not see — choose DankMaterialShell under Desktop wallpaper.',
				),
			).toBeVisible();
		});

		it('says when the owner did not follow within the wait', async () => {
			const decision = benchTheming('niri', {
				state: 'notFollowed',
				owner: 'DankMaterialShell',
				waitedMs: 10000,
			});
			await render(ThemingPanel, { inputs: { decision } });

			expect(
				screen.getByText(/did not rewrite its colours within 10 s/),
			).toBeVisible();
		});

		it('waits for the next wallpaper before saying anything', async () => {
			await render(ThemingPanel, {
				inputs: { decision: benchTheming('niri', null) },
			});

			expect(screen.getByText(/^Not checked yet/)).toBeVisible();
		});

		it('is silent when there is no owner to watch', async () => {
			await render(ThemingPanel, { inputs: { decision: browserTheming() } });

			expect(
				screen.queryByText(/^Seen:|^Not seen:|^Not checked yet/),
			).toBeNull();
		});
	});

	describe("this window's colour", () => {
		it('offers the desktop’s accent, names it and says only its hue counts', async () => {
			await render(ThemingPanel, { inputs: { decision: benchTheming() } });

			const choice = screen.getByRole('radiogroup', {
				name: 'Where this window takes its colour from',
			});
			expect(
				within(choice).getByRole('radio', { name: "The desktop's" }),
			).toBeChecked();
			expect(
				screen.getByText(/takes DankMaterialShell's accent, #6fd2ff/),
			).toBeVisible();
			expect(screen.getByText(/Only its hue counts/)).toBeVisible();
		});

		it('hands the choice up when the reader picks a group', async () => {
			const { fixture } = await render(ThemingPanel, {
				inputs: { decision: benchTheming() },
			});

			screen.getByRole('radio', { name: "A lighting group's" }).click();

			expect(fixture.componentInstance.interfaceColour()).toBe('group');
		});

		it('greys the desktop out when its colour cannot be read', async () => {
			await render(ThemingPanel, { inputs: { decision: browserTheming() } });

			expect(
				screen.getByRole('radio', { name: "The desktop's" }),
			).toBeDisabled();
			expect(
				screen.getByText(/The desktop's colour cannot be read here/),
			).toBeVisible();
		});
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
				'Moodlight is to run matugen image <wallpaper> after each wallpaper',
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
