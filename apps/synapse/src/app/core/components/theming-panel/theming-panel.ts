import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	model,
} from '@angular/core';
import type {
	ThemingContext,
	ThemingDecision,
	ThemingExamined,
} from '@synapse-copycat/backend-api';
import { ButtonGroup, type ButtonGroupOption } from '@synapse-copycat/ui';
import type { InterfaceColour } from '../../models/interface-colour';

/** The check after a wallpaper, in words — `ok` false when it casts doubt. */
type Proof = { state: string; ok: boolean };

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
	imports: [ButtonGroup],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemingPanel {
	/** `undefined` while the decision is on its way, or was unreadable. */
	readonly decision = input<ThemingDecision | undefined>(undefined);

	/**
	 * Where this window takes its colour from (THM-10). Two-way: the page
	 * saves it; this only offers the choice.
	 */
	readonly interfaceColour = model<InterfaceColour>('desktop');

	/** The desktop's choice greys out while its accent cannot be read. */
	protected readonly colourOptions = computed<ButtonGroupOption[]>(() => [
		{
			value: 'desktop',
			label: "The desktop's",
			disabled: !this.decision()?.accent,
		},
		{ value: 'group', label: "A lighting group's" },
	]);

	/** What the window's colour is, in words — and why, when it is not the desktop's. */
	protected readonly colourState = computed<string>(() => {
		const accent = this.decision()?.accent;
		if (!accent) {
			return "The desktop's colour cannot be read here — only a DankMaterialShell with its dynamic theme lets it be, for now — so the window takes a lighting group's.";
		}
		return this.interfaceColour() === 'desktop'
			? `The window takes ${accent.owner}'s accent, ${accent.colour}, and changes with every wallpaper. Only its hue counts: the lightness stays the window's own, so text keeps its contrast.`
			: `The window takes the colour of the group chosen on the dashboard — ${accent.owner}'s accent is ${accent.colour}.`;
	});

	protected onColour(value: string | undefined): void {
		if (value === 'desktop' || value === 'group')
			this.interfaceColour.set(value);
	}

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
						'Moodlight sets the wallpaper and leaves the colours to it — writing them too would make two writers on the same files.',
				};
			case 'drive':
				return {
					headline: `Moodlight is to run ${role.tool} after each wallpaper`,
					detail:
						'Decided, not done yet: for now Moodlight only reports what it would do.',
				};
			case 'advise':
				return {
					headline: 'Nothing makes the colours follow the wallpaper',
					detail: role.advice,
				};
		}
	});

	/**
	 * Whether the owner really followed the last wallpaper — the decision
	 * checked against what happened (THM-7). Absent when there is nothing to
	 * watch: a strategy that advises has no owner to check.
	 */
	protected readonly proof = computed<Proof | undefined>(() => {
		const decision = this.decision();
		if (!decision?.evidence) return undefined;
		const observed = decision.observed;
		if (!observed) {
			return {
				state: `Not checked yet — the next wallpaper Moodlight sets will show whether ${decision.evidence.owner} follows it.`,
				ok: true,
			};
		}
		switch (observed.state) {
			case 'followed':
				return {
					state: `Seen: ${observed.owner} rewrote its colours ${seconds(observed.afterMs)} after the last wallpaper.`,
					ok: true,
				};
			case 'notFollowed':
				return {
					state: `Not seen: ${observed.owner} did not rewrite its colours within ${seconds(observed.waitedMs)} of the last wallpaper — its theme may not be what its settings say.`,
					ok: false,
				};
			case 'bypassed':
				return {
					state: `The last wallpaper was set by ${observed.setter}, which ${observed.owner} does not see — choose ${observed.through} under Desktop wallpaper.`,
					ok: false,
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

/** `3 s`, `0.4 s` — to the tenth under ten seconds, whole above. */
function seconds(ms: number): string {
	const s = ms / 1000;
	return `${s < 10 ? Math.round(s * 10) / 10 : Math.round(s)} s`;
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
