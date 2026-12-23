import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
	type OnInit,
	signal,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
	type Ambience,
	type Blend,
	maskOf,
	single,
} from '@synapse-copycat/backend-api';
import {
	Button,
	CellGrid,
	NumberField,
	Panel,
	Select,
	type SelectOption,
	SliderComponent,
	SwitchComponent,
	TextField,
} from '@synapse-copycat/ui';
import { AmbiencePanel } from '../../core/components/ambience-panel/ambience-panel';
import { AmbiencePreview } from '../../core/components/ambience-preview/ambience-preview';
import { keyLabels } from '../../core/models/key-matrix';
import { ApplicationStore } from '../../core/stores/application-store';
import { StudioStore } from '../../core/stores/studio-store';
import { StackList, type StackMove } from './stack-list/stack-list';

/** The shapes the preview can draw on, before any device is asked. */
export const SHAPES = [
	{ value: '6x22', label: 'Keyboard — 6 × 22', rows: 6, columns: 22 },
	{ value: '4x6', label: 'Keypad — 4 × 6', rows: 4, columns: 6 },
	{ value: '1x14', label: 'Mouse or strip — 1 × 14', rows: 1, columns: 14 },
	{ value: '1x1', label: 'One LED — 1 × 1', rows: 1, columns: 1 },
] as const;

const BLENDS: readonly SelectOption[] = [
	{ value: 'over', label: 'Over — replaces what is beneath' },
	{ value: 'lighter', label: 'Lighter — the brighter of the two' },
	{ value: 'add', label: 'Add — light on light' },
	{ value: 'multiply', label: 'Multiply — darkens, a mask' },
];

/**
 * The effect studio: compositions of layers, each stacking effects.
 *
 * **An effect is an ambience** — the panel a group card uses, unchanged. A
 * layer stacks effects and lands on what is beneath with its own blend and
 * opacity; a composition stacks layers. What is built is saved by name in
 * the library and **given to a group as a copy** — editing the saved one
 * later does not reach the groups that took it.
 *
 * A group's plain ambience is a composition of one layer and one effect, so
 * a group opened here (`?group=<id>`) starts from what it shows.
 */
@Component({
	selector: 'studio-page',
	templateUrl: './studio-page.html',
	styleUrl: './studio-page.scss',
	imports: [
		AmbiencePanel,
		AmbiencePreview,
		Button,
		CellGrid,
		NumberField,
		Panel,
		Select,
		SliderComponent,
		StackList,
		SwitchComponent,
		TextField,
	],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StudioPage implements OnInit {
	readonly #studio = inject(StudioStore);
	readonly #app = inject(ApplicationStore);
	readonly #route = inject(ActivatedRoute);

	protected readonly draft = this.#studio.draft;
	protected readonly layerIndex = this.#studio.layer;
	protected readonly effectIndex = this.#studio.effect;
	protected readonly layer = this.#studio.currentLayer;
	protected readonly effect = this.#studio.currentEffect;
	protected readonly problem = this.#studio.problem;

	protected readonly blends = BLENDS;
	protected readonly shapes: readonly SelectOption[] = SHAPES;
	protected readonly shape = signal<string>(SHAPES[0].value);
	protected readonly geometry = computed(
		() => SHAPES.find((shape) => shape.value === this.shape()) ?? SHAPES[0],
	);

	// ── where the layer lands ───────────────────────────────────────────────

	/** The keys' names on a keyboard; a cell's place on anything else. */
	protected readonly cellLabels = computed(() => {
		const { rows, columns } = this.geometry();
		return rows >= 6 ? keyLabels(rows, columns) : [];
	});

	/** Whether the current layer names this shape, or follows `otherwise`. */
	protected readonly shapeNamed = computed(
		() => !!this.layer()?.selection.shapes?.[this.shape()],
	);

	/** What the current layer covers on the previewed shape, cell by cell. */
	protected readonly mask = computed(() => {
		const layer = this.layer();
		const { rows, columns } = this.geometry();
		const count = rows * columns;
		if (!layer) return Array<boolean>(count).fill(false);
		return maskOf(layer.selection, rows, columns) ?? Array(count).fill(false);
	});

	protected readonly coverCount = computed(
		() => this.mask().filter(Boolean).length,
	);

	protected onCells(mask: readonly boolean[]): void {
		this.#studio.setCover(this.shape(), mask, this.geometry().columns);
	}

	protected coverAll(): void {
		this.onCells(this.mask().map(() => true));
	}

	protected coverNone(): void {
		this.onCells(this.mask().map(() => false));
	}

	protected invert(): void {
		this.onCells(this.mask().map((on) => !on));
	}

	protected forgetShape(): void {
		this.#studio.forgetShape(this.shape());
	}

	protected onOtherwise(otherwise: boolean): void {
		this.#studio.setOtherwise(otherwise);
	}

	/** What happened last, said where a screen reader hears it. */
	protected readonly status = signal('');

	protected readonly layers = computed(() =>
		this.draft().layers.map(({ name, visible }) => ({ name, visible })),
	);

	protected readonly effects = computed(() =>
		(this.layer()?.effects ?? []).map((effect, index) => ({
			name: `${index + 1}. ${describe(effect.ambience)}`,
		})),
	);

	protected readonly library = computed<readonly SelectOption[]>(() =>
		this.#studio.library().map(({ name }) => ({ value: name, label: name })),
	);

	protected readonly groups = computed<readonly SelectOption[]>(() =>
		this.#app.groups().map(({ group }) => ({
			value: String(group.id),
			label: group.name,
		})),
	);
	/** Chosen in the list; until then, the first group — what the list shows. */
	protected readonly chosenTarget = signal<string | undefined>(undefined);
	protected readonly target = computed(
		() => this.chosenTarget() ?? this.groups()[0]?.value,
	);

	protected readonly named = computed(() => this.draft().name.trim() !== '');
	protected readonly saved = this.#studio.saved;

	async ngOnInit(): Promise<void> {
		await Promise.all([this.#studio.getLibrary(), this.#app.getGroups()]);
		// ⚠️ Read as text first: `Number(null)` is 0, which is a real group.
		const asked = this.#route.snapshot.queryParamMap.get('group');
		const wanted = asked === null ? Number.NaN : Number(asked);
		const status = this.#app.groups().find(({ group }) => group.id === wanted);
		if (status) {
			const { group } = status;
			this.#studio.open(
				group.composition ?? single(group.ambience, group.name),
			);
			this.chosenTarget.set(String(group.id));
			this.status.set(`Opened what ${group.name} shows.`);
		}
	}

	// ── the composition ────────────────────────────────────────────────────

	protected rename(name: string): void {
		this.#studio.rename(name);
	}

	protected async save(): Promise<void> {
		const name = this.draft().name.trim();
		if (await this.#studio.save({ ...this.draft(), name })) {
			this.status.set(`Saved ${name}.`);
		}
	}

	protected open(name: string | undefined): void {
		const chosen = this.#studio.library().find((kept) => kept.name === name);
		if (!chosen) return;
		this.#studio.open(chosen);
		this.status.set(`Opened ${chosen.name}.`);
	}

	protected startOver(): void {
		this.#studio.startOver();
		this.status.set('A new composition.');
	}

	protected async removeSaved(): Promise<void> {
		const name = this.draft().name;
		if (await this.#studio.remove(name)) {
			this.status.set(`${name} is no longer in the library.`);
		}
	}

	protected async give(): Promise<void> {
		const id = Number(this.target());
		const group = this.#app.groups().find((status) => status.group.id === id);
		if (!group) return;
		const outcome = await this.#app.setGroupComposition(id, this.draft());
		this.status.set(
			outcome.ok
				? `${group.group.name} now shows ${this.draft().name || 'this composition'} — a copy.`
				: `${group.group.name} could not take it.`,
		);
	}

	// ── layers ────────────────────────────────────────────────────────────

	protected chooseLayer(index: number): void {
		this.#studio.selectLayer(index);
	}

	protected addLayer(): void {
		this.#studio.addLayer();
	}

	protected removeLayer(index: number): void {
		this.#studio.removeLayer(index);
	}

	protected moveLayer({ from, to }: StackMove): void {
		this.#studio.moveLayer(from, to);
	}

	protected toggleLayer(index: number): void {
		const layer = this.draft().layers[index];
		if (layer) this.#studio.editLayer(index, { visible: !layer.visible });
	}

	protected renameLayer(name: string): void {
		this.#studio.editLayer(this.layerIndex(), { name: name.trim() || 'Layer' });
	}

	protected layerBlend(blend: string | undefined): void {
		this.#studio.editLayer(this.layerIndex(), { blend: blend as Blend });
	}

	protected layerOpacity(percent: number): void {
		this.#studio.editLayer(this.layerIndex(), { opacity: percent / 100 });
	}

	// ── keeping time ──────────────────────────────────────────────────────

	protected onKeepTime(on: boolean): void {
		this.#studio.setTempo(on ? (this.draft().tempo ?? 120) : null);
	}

	protected onTempo(bpm: number): void {
		this.#studio.setTempo(bpm);
	}

	protected onInTime(on: boolean): void {
		this.#studio.setBeats(on ? (this.effect()?.beats ?? 4) : null);
	}

	protected onBeats(beats: number): void {
		this.#studio.setBeats(beats);
	}

	// ── effects ───────────────────────────────────────────────────────────

	protected chooseEffect(index: number): void {
		this.#studio.selectEffect(index);
	}

	protected addEffect(): void {
		this.#studio.addEffect();
	}

	protected removeEffect(index: number): void {
		this.#studio.removeEffect(index);
	}

	protected moveEffect({ from, to }: StackMove): void {
		this.#studio.moveEffect(from, to);
	}

	protected effectBlend(blend: string | undefined): void {
		this.#studio.editEffect(this.effectIndex(), { blend: blend as Blend });
	}

	protected onAmbience(ambience: Ambience): void {
		this.#studio.setAmbience(ambience);
	}
}

/** An effect in a few words, for its line in the list. */
export function describe(ambience: Ambience): string {
	const { colour, motion } = ambience;
	const hue =
		colour.origin?.kind === 'rainbow'
			? 'Rainbow'
			: colour.colours.length === 1
				? colour.colours[0]
				: `${colour.colours.length} colours`;
	const moves: Record<string, string> = {
		none: 'still',
		wave: 'wave',
		pulse: 'pulse',
		starlight: 'stars',
		reactive: 'on presses',
	};
	return [hue, moves[motion.type], ambience.reaction ? '+ presses' : '']
		.filter(Boolean)
		.join(' · ');
}
