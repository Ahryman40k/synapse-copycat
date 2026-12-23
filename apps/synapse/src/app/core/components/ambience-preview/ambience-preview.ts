import {
	afterNextRender,
	ChangeDetectionStrategy,
	Component,
	computed,
	DestroyRef,
	inject,
	input,
	signal,
} from '@angular/core';
import {
	type Ambience,
	at,
	type Composition,
	composeLayers,
	lasts,
	type Press,
	single,
	still,
	type Struck,
} from '@synapse-copycat/backend-api';
import { keyPosition } from '../../models/key-matrix';

/**
 * What an ambience looks like, drawn here rather than on a device.
 *
 * Composed in TypeScript by `composeStrip`, not fetched from the backend.
 * Shipping frames across the IPC thirty times a second to fill a row of
 * coloured boxes would be absurd, and a preview that needs a running daemon is
 * no use to the first-run wizard — which has to show an ambience before
 * anything is plugged in.
 *
 * A strip by default, a grid when asked for `rows`. A strip is a one-row
 * device, and shows it honestly: a vertical wave breathes on it. Where an
 * ambience is being authored — a wave pointed up, stars scattered — the grid
 * is what shows it.
 */
@Component({
	selector: 'ambience-preview',
	templateUrl: './ambience-preview.html',
	styleUrl: './ambience-preview.scss',
	host: {
		role: 'img',
		'[attr.aria-label]': 'ariaLabel()',
		'[class.ambience-preview--grid]': 'rows() > 1',
		'[style.grid-template-columns]': "'repeat(' + columns() + ', 1fr)'",
		'(window:keydown)': 'onKey($event)',
		'(click)': 'onClick()',
	},
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AmbiencePreview {
	/** One ambience — what a group card shows. */
	readonly ambience = input<Ambience | undefined>(undefined);

	/**
	 * Layers from the studio, drawn instead of `ambience` when given — what a
	 * group holding a composition, and the studio itself, show.
	 */
	readonly composition = input<Composition | null | undefined>(undefined);

	/** What is drawn: the composition, or the ambience as one. */
	protected readonly drawn = computed(
		() => this.composition() ?? single(this.ambience() ?? still('#000000')),
	);

	/** How long a press matters for, the longest of the reactions in it. */
	readonly #lasts = computed(() => {
		const reactions = this.drawn()
			.layers.filter((layer) => layer.visible)
			.flatMap((layer) => layer.effects)
			.map((effect) => effect.ambience.reaction)
			.filter((reaction) => !!reaction);
		return reactions.length ? Math.max(...reactions.map(lasts)) : null;
	});

	/** How many cells to draw. Not a device's width — a legible one. */
	readonly columns = input(24);

	/** How many rows. One is a strip; more draws a grid, like a keyboard. */
	readonly rows = input(1);

	/**
	 * Frozen at a chosen instant instead of running.
	 *
	 * For a story, a screenshot, or a reader who would rather it held still.
	 * Nothing here animates in a test unless a test asks it to.
	 */
	readonly frozenAt = input<number | undefined>(undefined);

	readonly ariaLabel = input('Ambience preview');

	private readonly seconds = signal(0);

	/** Presses heard, and when — in the preview's own seconds. */
	readonly #presses = signal<readonly { struck: Struck; at: number }[]>([]);

	protected readonly cells = computed(() => {
		const now = this.seconds();
		const lasting = this.#lasts();
		const presses: Press[] =
			lasting !== null
				? this.#presses()
						.map(({ struck, at: when }) => ({ struck, age: now - when }))
						.filter(({ age }) => age >= 0 && age <= lasting)
				: [];
		return composeLayers(
			this.drawn(),
			this.rows(),
			this.columns(),
			at(now),
			presses,
		).flat();
	});

	/**
	 * The browser's keys stand in for the keyboard's, so a reaction can be
	 * tried with no device and no daemon — the mock path, which is the first
	 * one. On a grid tall enough to be a keyboard the key lights where it sits;
	 * on a strip, the whole strip answers.
	 */
	protected onKey(event: KeyboardEvent): void {
		if (this.#lasts() === null || event.repeat) return;
		const place = this.rows() >= 6 ? keyPosition(event.code) : undefined;
		this.#press(
			place
				? { kind: 'key', row: place[0], column: place[1] }
				: { kind: 'whole' },
		);
	}

	/** A click on the preview is a click on a mouse: the whole device. */
	protected onClick(): void {
		if (this.#lasts() !== null) this.#press({ kind: 'whole' });
	}

	#press(struck: Struck): void {
		const now = this.seconds();
		this.#presses.update((presses) => [
			// Older than any reaction lasts: forgotten.
			...presses.filter(({ at: when }) => now - when < 10),
			{ struck, at: now },
		]);
	}

	constructor() {
		const destroyRef = inject(DestroyRef);

		afterNextRender(() => {
			const frozen = this.frozenAt();
			if (frozen !== undefined) {
				this.seconds.set(frozen);
				return;
			}

			// `prefers-reduced-motion` is honoured: an animation nobody asked
			// for is exactly what that setting is about, and a still frame still
			// shows the colours.
			const reduced =
				typeof matchMedia === 'function' &&
				matchMedia('(prefers-reduced-motion: reduce)').matches;
			if (reduced) return;

			const started = performance.now();
			let frame = 0;

			const draw = (now: number) => {
				this.seconds.set((now - started) / 1000);
				frame = requestAnimationFrame(draw);
			};
			frame = requestAnimationFrame(draw);

			// The loop outlives the component otherwise, and keeps a signal alive
			// with it — a leak per preview opened.
			destroyRef.onDestroy(() => cancelAnimationFrame(frame));
		});
	}
}
