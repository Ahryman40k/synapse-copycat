import {
	ChangeDetectionStrategy,
	Component,
	computed,
	model,
} from '@angular/core';
import { fixedColour, rainbowColour } from '@synapse-copycat/backend-api';
import type {
	Ambience,
	BrightnessSource,
	ColourSource,
	Direction,
	MotionSource,
	Reaction,
	Spread,
} from '@synapse-copycat/backend-api';
import {
	type SelectOption,
	ColorPicker,
	DirectionPicker,
	NumberField,
	Panel,
	Select,
	SliderComponent,
	SwitchComponent,
} from '@synapse-copycat/ui';

/**
 * The three channels of an ambience, and whatever each one's source needs.
 *
 * The panel is the model made visible: colour, motion and brightness are
 * chosen independently, so the wallpaper can decide the hue while audio decides
 * the movement and the hour decides how bright it all is. Nothing has to win,
 * because they are not asking for the same thing.
 *
 * `none` and the sources with no settings show nothing further — a row of
 * controls that do nothing says less than an empty row.
 */

/**
 * The three presets the reader chooses between.
 *
 * ⚠️ Not `ColourSource['type']` any more — there is one colour source now, and
 * a fixed colour and a rainbow are palettes it can hold. What the select picks
 * is therefore the palette's **origin**, which is also what the group card
 * reads to name it. A palette taken from a wallpaper is edited as `custom`:
 * its provenance is a fact about where it came from, not a fourth mode.
 */
type ColourKind = 'solid' | 'rainbow' | 'custom';

/** Which preset a source counts as, for the select and the memory. */
const kindOf = (colour: ColourSource): ColourKind =>
	colour.origin.kind === 'solid' || colour.origin.kind === 'rainbow'
		? colour.origin.kind
		: 'custom';
type MotionKind = MotionSource['type'];
type BrightnessKind = BrightnessSource['type'];

const COLOUR_SOURCES: readonly SelectOption[] = [
	{ value: 'solid', label: 'One colour' },
	{ value: 'rainbow', label: 'Rainbow' },
	{ value: 'custom', label: 'A palette' },
];

/** How many colours a palette may hold. */
const PALETTE_MOST = 8;

const MOTION_SOURCES: readonly SelectOption[] = [
	{ value: 'none', label: 'Still' },
	{ value: 'wave', label: 'Wave' },
	{ value: 'pulse', label: 'Pulse' },
	{ value: 'starlight', label: 'Starlight' },
	// Dark until a press: the reaction alone lights it.
	{ value: 'reactive', label: 'Reactive' },
];

const REACTION_COLOURS: readonly SelectOption[] = [
	{ value: 'ambience', label: "The ambience's colour" },
	{ value: 'fixed', label: 'One colour' },
];

const SPREADS: readonly SelectOption[] = [
	{ value: 'none', label: 'The key only' },
	{ value: 'ripple', label: 'A ripple' },
	{ value: 'wave', label: 'A wave along the row' },
	{ value: 'flash', label: 'A flash' },
];

/** What a reaction starts as: a ripple a width a second, everywhere. */
const REACTION_DEFAULT: Reaction = {
	colour: { kind: 'ambience' },
	key: 800,
	spread: { type: 'ripple', speed: 1, width: 0.08 },
	fade: 1000,
	reach: null,
};

const SPREAD_DEFAULTS: Record<Spread['type'], Spread> = {
	none: { type: 'none' },
	ripple: { type: 'ripple', speed: 1, width: 0.08 },
	wave: { type: 'wave', speed: 1, width: 0.08 },
	flash: { type: 'flash' },
};

const BRIGHTNESS_SOURCES: readonly SelectOption[] = [
	{ value: 'fixed', label: 'One level' },
	{ value: 'circadian', label: 'Follow the hour' },
];

/** The speeds that take an exact figure beside their slider. */
type ExactSpeed =
	| 'drift'
	| 'rainbow'
	| 'wave'
	| 'twinkle'
	| 'pulse'
	| 'key'
	| 'fade'
	| 'spreadSpeed';

/** What a source starts as when it is first chosen. */
const DEFAULTS = {
	colour: {
		solid: fixedColour('#00ff00'),
		rainbow: rainbowColour(0.2, 1),
		// Held still by default: a palette taken from a picture is about the
		// picture, and drifting loses the mapping.
		custom: {
			type: 'palette' as const,
			colours: ['#00ff00', '#0033ff'],
			turnsPerSecond: 0,
			repeats: 1,
			origin: { kind: 'custom' as const },
		},
	},
	motion: {
		none: { type: 'none' },
		wave: { type: 'wave', lapsPerSecond: 0.5, width: 0.2, direction: 'right' },
		pulse: { type: 'pulse', period: 2000 },
		// A third of the LEDs, each rising and fading over a second and a half:
		// a sky, not a strobe.
		starlight: { type: 'starlight', density: 0.3, twinkle: 1500 },
		reactive: { type: 'reactive' },
	},
	brightness: {
		fixed: { type: 'fixed', level: 1 },
		circadian: { type: 'circadian', day: 1, night: 0.2 },
	},
} as const;

@Component({
	selector: 'ambience-panel',
	templateUrl: './ambience-panel.html',
	styleUrl: './ambience-panel.scss',
	imports: [
		Panel,
		Select,
		SliderComponent,
		SwitchComponent,
		ColorPicker,
		DirectionPicker,
		NumberField,
	],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AmbiencePanel {
	protected readonly colourSources = COLOUR_SOURCES;
	protected readonly motionSources = MOTION_SOURCES;
	protected readonly brightnessSources = BRIGHTNESS_SOURCES;

	readonly ambience = model.required<Ambience>();

	/** Nothing can be changed — a group someone else is editing, or a preview. */
	readonly disabled = model(false);

	/**
	 * What each source was last tuned to, so switching away and back does not
	 * lose it.
	 *
	 * Kept here rather than in `Ambience`, which carries only the source that
	 * is active: the wire shape should describe what is showing, not everything
	 * the user has tried. The cost is that it is forgotten when the panel is
	 * destroyed, which is the right trade for a convenience.
	 */
	readonly #remembered = {
		colour: new Map<ColourKind, ColourSource>(),
		motion: new Map<MotionKind, MotionSource>(),
		brightness: new Map<BrightnessKind, BrightnessSource>(),
	};

	protected readonly colour = computed(() => this.ambience().colour);
	protected readonly motion = computed(() => this.ambience().motion);
	protected readonly brightness = computed(() => this.ambience().brightness);

	/**
	 * The active source, narrowed, or `undefined`.
	 *
	 * The template cannot do this itself: Angular checks
	 * `colour().type === 'fixed' ? colour().rgb : ''` as two unrelated calls and
	 * never narrows the second, so `rgb` is not a property of the union. Narrowed
	 * here and taken with `@if (… ; as …)`, each block sees one concrete source
	 * and the compiler agrees.
	 */
	protected readonly solid = computed(() => {
		const colour = this.colour();
		return kindOf(colour) === 'solid' ? colour : undefined;
	});
	protected readonly rainbow = computed(() => {
		const colour = this.colour();
		return kindOf(colour) === 'rainbow' ? colour : undefined;
	});
	protected readonly palette = computed(() => {
		const colour = this.colour();
		return kindOf(colour) === 'custom' ? colour : undefined;
	});

	/** Which preset the select shows as chosen. */
	protected readonly colourKind = computed(() => kindOf(this.colour()));

	/** Room for another. A palette of one is legal; a palette of none is not. */
	protected readonly canAddColour = computed(
		() => (this.palette()?.colours.length ?? 0) < PALETTE_MOST,
	);
	protected readonly canRemoveColour = computed(
		() => (this.palette()?.colours.length ?? 0) > 1,
	);
	protected readonly wave = computed(() => {
		const motion = this.motion();
		return motion.type === 'wave' ? motion : undefined;
	});
	protected readonly pulse = computed(() => {
		const motion = this.motion();
		return motion.type === 'pulse' ? motion : undefined;
	});
	protected readonly starlight = computed(() => {
		const motion = this.motion();
		return motion.type === 'starlight' ? motion : undefined;
	});
	protected readonly reactionColours = REACTION_COLOURS;
	protected readonly spreads = SPREADS;
	protected readonly reaction = computed(
		() => this.ambience().reaction ?? undefined,
	);
	protected readonly travelling = computed(() => {
		const spread = this.reaction()?.spread;
		return spread?.type === 'ripple' || spread?.type === 'wave'
			? spread
			: undefined;
	});
	protected readonly fixedLevel = computed(() => {
		const brightness = this.brightness();
		return brightness.type === 'fixed' ? brightness : undefined;
	});
	protected readonly circadian = computed(() => {
		const brightness = this.brightness();
		return brightness.type === 'circadian' ? brightness : undefined;
	});

	// ── choosing a source ─────────────────────────────────────────────────────

	protected onColourKind(kind: string | undefined): void {
		if (!kind) return;
		this.#remember('colour', this.colour());
		this.#patch({
			colour: (this.#remembered.colour.get(kind as ColourKind) ??
				DEFAULTS.colour[kind as ColourKind]) as ColourSource,
		});
	}

	protected onMotionKind(kind: string | undefined): void {
		if (!kind) return;
		this.#remember('motion', this.motion());
		this.#patch({
			motion: (this.#remembered.motion.get(kind as MotionKind) ??
				DEFAULTS.motion[kind as MotionKind]) as MotionSource,
			// Dark with nothing to light it would be a group switched off by
			// another name: choosing "reactive" turns the reaction on.
			...(kind === 'reactive' && !this.reaction()
				? { reaction: REACTION_DEFAULT }
				: {}),
		});
	}

	// ── the reaction ──────────────────────────────────────────────────────────

	protected onReacts(reacts: boolean): void {
		this.#patch({
			reaction: reacts ? REACTION_DEFAULT : null,
			// The other way round from choosing "reactive": dark with nothing to
			// light it any more goes back to still.
			...(!reacts && this.motion().type === 'reactive'
				? { motion: DEFAULTS.motion.none }
				: {}),
		});
	}

	protected onReactionColourKind(kind: string | undefined): void {
		const reaction = this.reaction();
		if (!reaction || !kind) return;
		this.#patchReaction({
			colour:
				kind === 'fixed'
					? { kind: 'fixed', rgb: '#ffffff' }
					: { kind: 'ambience' },
		});
	}

	protected onReactionColour(rgb: string | undefined): void {
		if (rgb) this.#patchReaction({ colour: { kind: 'fixed', rgb } });
	}

	/** Tenths of a second on the slider, milliseconds on the wire. */
	protected onReactionTime(field: 'key' | 'fade', tenths: number): void {
		this.#patchReaction({ [field]: Math.max(100, tenths * 100) });
	}

	protected onSpreadKind(kind: string | undefined): void {
		if (!kind) return;
		this.#patchReaction({ spread: SPREAD_DEFAULTS[kind as Spread['type']] });
	}

	/** Percent of a device width on the slider. */
	protected onSpread(field: 'speed' | 'width', value: number): void {
		const spread = this.travelling();
		if (!spread) return;
		this.#patchReaction({ spread: { ...spread, [field]: value / 100 } });
	}

	protected onLimited(limited: boolean): void {
		this.#patchReaction({ reach: limited ? 0.2 : null });
	}

	protected onReach(value: number): void {
		this.#patchReaction({ reach: value / 100 });
	}

	#patchReaction(part: Partial<Reaction>): void {
		const reaction = this.reaction();
		if (reaction) this.#patch({ reaction: { ...reaction, ...part } });
	}

	protected onBrightnessKind(kind: string | undefined): void {
		if (!kind) return;
		this.#remember('brightness', this.brightness());
		this.#patch({
			brightness: (this.#remembered.brightness.get(kind as BrightnessKind) ??
				DEFAULTS.brightness[kind as BrightnessKind]) as BrightnessSource,
		});
	}

	// ── tuning the chosen source ──────────────────────────────────────────────

	protected onColour(rgb: string | undefined): void {
		// The picker is not `clearable`, so `undefined` cannot arrive.
		if (rgb) this.#patch({ colour: fixedColour(rgb) });
	}

	// ── the palette ───────────────────────────────────────────────────────────

	protected onPaletteColour(index: number, rgb: string | undefined): void {
		const palette = this.palette();
		// The picker is not `clearable`, so `undefined` cannot arrive.
		if (!palette || !rgb) return;

		const colours = palette.colours.map((existing, at) =>
			at === index ? rgb : existing,
		);
		this.#patch({ colour: { ...palette, colours } });
	}

	protected addColour(): void {
		const palette = this.palette();
		if (!palette || !this.canAddColour()) return;

		// A copy of the last, so the new entry is visible and the reader picks
		// what it becomes rather than hunting for where it went.
		const last = palette.colours[palette.colours.length - 1];
		this.#patch({
			colour: { ...palette, colours: [...palette.colours, last] },
		});
	}

	protected removeColour(index: number): void {
		const palette = this.palette();
		if (!palette || !this.canRemoveColour()) return;

		this.#patch({
			colour: {
				...palette,
				colours: palette.colours.filter((_, at) => at !== index),
			},
		});
	}

	protected onPaletteDrift(value: number): void {
		const palette = this.palette();
		if (!palette) return;
		this.#patch({
			colour: { ...palette, turnsPerSecond: this.#hundredth(value) },
		});
	}

	/**
	 * `spread` is the palette's `repeats` under its old name — how much of the
	 * wheel is visible across the device at once. Kept as the reader's word
	 * because "repeats" describes a photograph's colours, not a hue sweep.
	 */
	protected onRainbow(field: 'turnsPerSecond' | 'spread', value: number): void {
		const colour = this.colour();
		if (kindOf(colour) !== 'rainbow') return;
		const key = field === 'spread' ? 'repeats' : 'turnsPerSecond';
		this.#patch({ colour: { ...colour, [key]: this.#hundredth(value) } });
	}

	protected onWave(field: 'lapsPerSecond' | 'width', value: number): void {
		const motion = this.motion();
		if (motion.type !== 'wave') return;
		this.#patch({ motion: { ...motion, [field]: this.#hundredth(value) } });
	}

	protected onDirection(direction: Direction): void {
		const motion = this.motion();
		if (motion.type !== 'wave') return;
		this.#patch({ motion: { ...motion, direction } });
	}

	protected onDensity(value: number): void {
		const motion = this.motion();
		if (motion.type !== 'starlight') return;
		this.#patch({ motion: { ...motion, density: this.#hundredth(value) } });
	}

	/** Tenths of a second on the slider, milliseconds on the wire. */
	protected onTwinkle(value: number): void {
		const motion = this.motion();
		if (motion.type !== 'starlight') return;
		this.#patch({
			motion: { ...motion, twinkle: Math.max(100, value * 100) },
		});
	}

	/** The slider is in tenths of a second; the wire is in milliseconds. */
	protected onPulse(value: number): void {
		this.#patch({
			motion: { type: 'pulse', period: Math.max(1, value * 100) },
		});
	}

	protected onLevel(value: number): void {
		this.#patch({
			brightness: { type: 'fixed', level: this.#hundredth(value) },
		});
	}

	protected onCircadian(field: 'day' | 'night', value: number): void {
		const brightness = this.brightness();
		if (brightness.type !== 'circadian') return;
		this.#patch({
			brightness: { ...brightness, [field]: this.#hundredth(value) },
		});
	}

	/**
	 * A speed typed exactly, in its own unit — turns or crossings per second,
	 * seconds — rather than the slider's whole steps. May go past the
	 * slider's end: the slider says roughly, this says exactly.
	 */
	protected exact(field: ExactSpeed, value: number): void {
		const colour = this.colour();
		const motion = this.motion();
		switch (field) {
			case 'drift':
			case 'rainbow':
				this.#patch({ colour: { ...colour, turnsPerSecond: value } });
				return;
			case 'wave':
				if (motion.type === 'wave') {
					this.#patch({ motion: { ...motion, lapsPerSecond: value } });
				}
				return;
			case 'twinkle':
				if (motion.type === 'starlight') {
					this.#patch({
						motion: { ...motion, twinkle: Math.max(50, value * 1000) },
					});
				}
				return;
			case 'pulse':
				this.#patch({
					motion: { type: 'pulse', period: Math.max(1, value * 1000) },
				});
				return;
			case 'key':
			case 'fade':
				this.#patchReaction({ [field]: Math.round(value * 1000) });
				return;
			case 'spreadSpeed': {
				const spread = this.travelling();
				if (spread)
					this.#patchReaction({ spread: { ...spread, speed: value } });
				return;
			}
		}
	}

	/** The pulse's period in seconds, for its exact figure. */
	protected pulseSeconds(): number {
		const motion = this.motion();
		return motion.type === 'pulse' ? motion.period / 1000 : 2;
	}

	// ── reading a source back onto a slider ───────────────────────────────────

	/**
	 * Sliders work in whole numbers, the model in 0..1. Every conversion goes
	 * through these two, so a rounding difference cannot creep in on one side.
	 */
	protected percent(value: number): number {
		return Math.round(value * 100);
	}

	protected tenths(milliseconds: number): number {
		return Math.round(milliseconds / 100);
	}

	protected pulseTenths(): number {
		const motion = this.motion();
		return motion.type === 'pulse' ? Math.round(motion.period / 100) : 20;
	}

	#hundredth(value: number): number {
		return Math.min(1, Math.max(0, value / 100));
	}

	#patch(part: Partial<Ambience>): void {
		this.ambience.update((ambience) => ({ ...ambience, ...part }));
	}

	#remember<K extends 'colour' | 'motion' | 'brightness'>(
		channel: K,
		source: Ambience[K],
	): void {
		// One map per channel, keyed by what the select calls the source. For
		// colour that is the palette's origin, not its `type` — every colour is
		// a palette now, so the tag no longer distinguishes the presets.
		const key =
			channel === 'colour' ? kindOf(source as ColourSource) : source.type;
		(this.#remembered[channel] as Map<string, Ambience[K]>).set(key, source);
	}
}
