import type {
	ThemingAccent,
	ThemingContext,
	ThemingDecision,
	ThemingEvidence,
	ThemingExamined,
	ThemingObservation,
	ThemingRole,
	ThemingStrategy,
} from './theming';

/**
 * Hand-written decisions for the mock and the stories.
 *
 * ⚠️ Not the algorithm re-implemented: the order and the verdicts live in
 * Rust (`libs/theming`), and a second copy here would drift. These are
 * answers the backend gives for known machines, written out.
 */

const LABELS: Record<ThemingStrategy, string> = {
	dmsDynamic: 'DankMaterialShell, dynamic theme',
	dmsFixed: 'DankMaterialShell, fixed theme',
	kdeWallpaperAccent: 'Plasma, accent from wallpaper',
	kdeFixedAccent: 'Plasma, fixed accent',
	gnomeAccent: 'GNOME accent colour',
	matugen: 'matugen and your templates',
	unassisted: 'Nothing follows',
};

const FALLBACK =
	'the fallback — it claims whatever the machine runs, and wins only when nothing above did';

/**
 * A decision from its parts: each strategy's verdict in the backend's order,
 * the first claim chosen — as `decide.rs` does, for a table already decided.
 */
export function themingDecision(
	context: ThemingContext,
	verdicts: Record<
		Exclude<ThemingStrategy, 'unassisted'>,
		{ claims: boolean; reason: string }
	>,
	role: ThemingRole,
	proof: {
		evidence: ThemingEvidence | null;
		observed: ThemingObservation | null;
		accent?: ThemingAccent | null;
	} = { evidence: null, observed: null },
): ThemingDecision {
	const examined: ThemingExamined[] = [
		...(Object.keys(verdicts) as Exclude<ThemingStrategy, 'unassisted'>[]).map(
			(strategy) => ({
				strategy,
				label: LABELS[strategy],
				verdict: verdicts[strategy].claims
					? ('claims' as const)
					: ('passes' as const),
				reason: verdicts[strategy].reason,
			}),
		),
		{
			strategy: 'unassisted',
			label: LABELS.unassisted,
			verdict: 'claims',
			reason: FALLBACK,
		},
	];
	const chosen =
		examined.find((step) => step.verdict === 'claims')?.strategy ??
		'unassisted';
	return { context, chosen, role, examined, accent: null, ...proof };
}

const pass = (reason: string) => ({ claims: false, reason });
const claim = (reason: string) => ({ claims: true, reason });
const NOT_KDE = pass('the desktop is not KDE Plasma');

/**
 * What a browser gets: no session, no process list, no `PATH` — so the
 * fallback, honestly.
 */
export function browserTheming(): ThemingDecision {
	return themingDecision(
		{
			os: null,
			session: { desktop: null, kind: null },
			dms: null,
			kdeAccentFromWallpaper: null,
			gsettings: false,
			matugen: null,
		},
		{
			dmsDynamic: pass('DankMaterialShell does not run'),
			dmsFixed: pass('DankMaterialShell does not run'),
			kdeWallpaperAccent: NOT_KDE,
			kdeFixedAccent: NOT_KDE,
			gnomeAccent: pass('the desktop is not GNOME'),
			matugen: pass('matugen is not installed'),
		},
		{
			mode: 'advise',
			advice:
				'Only the desktop application can look at the machine — run it under Tauri',
		},
	);
}

const DMS_COLOURS = '/home/you/.cache/DankMaterialShell/dms-colors.json';

/** The primary DMS wrote on the bench — the borders' light blue. */
export const DMS_PRIMARY = '#6fd2ff';

/** What proves DMS followed — its colour file, through its own setter. */
export const DMS_EVIDENCE: ThemingEvidence = {
	owner: 'DankMaterialShell',
	through: 'DankMaterialShell',
	files: [DMS_COLOURS],
};

/**
 * The bench, as `cargo run -p theming --example detect` printed it: Arch,
 * DankMaterialShell in its dynamic theme, matugen without templates — and,
 * by default, DMS seen rewriting its colours three seconds after a
 * wallpaper, as it did there.
 */
export function benchTheming(
	desktop = 'niri',
	observed: ThemingObservation | null = {
		state: 'followed',
		owner: 'DankMaterialShell',
		file: DMS_COLOURS,
		afterMs: 3000,
	},
): ThemingDecision {
	return themingDecision(
		{
			os: { id: 'arch', name: 'Arch Linux' },
			session: { desktop, kind: 'wayland' },
			dms: { theme: 'dynamic', colours: DMS_COLOURS, primary: DMS_PRIMARY },
			kdeAccentFromWallpaper: null,
			gsettings: true,
			matugen: { configured: false },
		},
		{
			dmsDynamic: claim(
				'DankMaterialShell runs with its dynamic theme: it regenerates every colour from the wallpaper it draws',
			),
			dmsFixed: pass('its theme is dynamic'),
			kdeWallpaperAccent: NOT_KDE,
			kdeFixedAccent: NOT_KDE,
			gnomeAccent: pass('the desktop is not GNOME'),
			matugen: pass(
				'matugen is installed without a config.toml — it would have no template to fill',
			),
		},
		{ mode: 'delegate', owner: 'DankMaterialShell' },
		{
			evidence: DMS_EVIDENCE,
			observed,
			accent: { owner: 'DankMaterialShell', colour: DMS_PRIMARY },
		},
	);
}
