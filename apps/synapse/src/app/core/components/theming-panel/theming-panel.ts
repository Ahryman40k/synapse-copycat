import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
} from '@angular/core';
import type {
	ThemingContext,
	ThemingDecision,
	ThemingExamined,
} from '@synapse-copycat/backend-api';

/** One fact of the context: what it is about, and what was found. */
type Fact = { what: string; state: string; found: boolean };

/** One step of the algorithm, as the list shows it. */
type Step = ThemingExamined & {
	/** `chosen`, `also` (claims too, but asked later) or `passes`. */
	outcome: 'chosen' | 'also' | 'passes';
};

/**
 * Who makes the desktop's colours follow the wallpaper — and **how that was
 * decided**, shown whole: the facts found on the machine, then every
 * strategy in the order the backend asked them, the chosen one marked.
 *
 * The decision itself is made in Rust (`libs/theming`); this only says what
 * it means. Nothing here reads a desktop's name to decide anything: the role
 * (delegate, drive, advise) carries the outcome.
 *
 * Renders content only — the page draws the frame and names the section.
 */
@Component({
	selector: 'theming-panel',
	templateUrl: './theming-panel.html',
	styleUrl: './theming-panel.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemingPanel {
	/** `undefined` while the decision is on its way, or was unreadable. */
	readonly decision = input<ThemingDecision | undefined>(undefined);

	/** The outcome in one sentence, by role — and what follows from it. */
	protected readonly verdict = computed<
		{ headline: string; detail: string } | undefined
	>(() => {
		const decision = this.decision();
		if (!decision) return undefined;
		const role = decision.role;
		switch (role.mode) {
			case 'delegate':
				return {
					headline: `${role.owner} makes the colours follow the wallpaper`,
					detail:
						'Synapse sets the wallpaper and leaves the colours to it — writing them too would make two writers on the same files.',
				};
			case 'drive':
				return {
					headline: `Synapse is to run ${role.tool} after each wallpaper`,
					detail:
						'Decided, not done yet: for now Synapse only reports what it would do.',
				};
			case 'advise':
				return {
					headline: 'Nothing makes the colours follow the wallpaper',
					detail: role.advice,
				};
		}
	});

	/** Stage 1 — what was found on the machine. */
	protected readonly facts = computed<Fact[]>(() => {
		const context = this.decision()?.context;
		return context ? describe(context) : [];
	});

	/** Stages 2 and 3 — every verdict, in order, the winner marked. */
	protected readonly steps = computed<Step[]>(() => {
		const decision = this.decision();
		if (!decision) return [];
		return decision.examined.map((step) => ({
			...step,
			outcome:
				step.strategy === decision.chosen
					? 'chosen'
					: step.verdict === 'claims'
						? 'also'
						: 'passes',
		}));
	});

	protected mark(step: Step): string {
		switch (step.outcome) {
			case 'chosen':
				return 'Chosen';
			case 'also':
				return 'Would claim too — asked later';
			case 'passes':
				return 'Passes';
		}
	}
}

/** The context as lines a reader can check against their machine. */
function describe(context: ThemingContext): Fact[] {
	const { desktop, kind } = context.session;
	const session =
		kind === 'x11' ? 'X11' : kind === 'wayland' ? 'Wayland' : null;
	return [
		{
			what: 'System',
			state: context.os?.name ?? 'Not said (/etc/os-release unreadable)',
			found: context.os !== null,
		},
		{
			what: 'Desktop',
			state: desktop
				? [desktop, session].filter(Boolean).join(' · ')
				: 'The session does not say',
			found: desktop !== null,
		},
		{
			what: 'DankMaterialShell',
			state: context.dms
				? `Running — ${context.dms.theme ? `theme "${context.dms.theme}"` : 'settings unreadable'}`
				: 'Not running',
			found: context.dms !== null,
		},
		{
			what: 'Plasma accent',
			state:
				context.kdeAccentFromWallpaper === null
					? 'Not set (not Plasma, or never changed)'
					: context.kdeAccentFromWallpaper
						? 'From the wallpaper'
						: 'Fixed',
			found: context.kdeAccentFromWallpaper !== null,
		},
		{
			what: 'gsettings',
			state: context.gsettings ? 'Installed' : 'Not installed',
			found: context.gsettings,
		},
		{
			what: 'matugen',
			state: context.matugen
				? context.matugen.configured
					? 'Installed, with templates'
					: 'Installed, no config.toml'
				: 'Not installed',
			found: context.matugen !== null,
		},
	];
}
