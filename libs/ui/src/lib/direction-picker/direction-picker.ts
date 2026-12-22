import {
	ChangeDetectionStrategy,
	Component,
	ElementRef,
	inject,
	input,
	model,
} from '@angular/core';

/** The eight ways a compass points, named as a screen is seen. */
export type CompassDirection =
	| 'up'
	| 'upRight'
	| 'right'
	| 'downRight'
	| 'down'
	| 'downLeft'
	| 'left'
	| 'upLeft';

type Cell = {
	direction: CompassDirection;
	/** Degrees clockwise from up: one arrow, turned, so all eight are alike. */
	angle: number;
	label: string;
	/** Grid placement, 1-based. */
	row: number;
	column: number;
};

/** Clockwise from up — the order the arrow keys step through. */
const CELLS: readonly Cell[] = [
	{ direction: 'up', angle: 0, label: 'Up', row: 1, column: 2 },
	{
		direction: 'upRight',
		angle: 45,
		label: 'Up and right',
		row: 1,
		column: 3,
	},
	{ direction: 'right', angle: 90, label: 'Right', row: 2, column: 3 },
	{
		direction: 'downRight',
		angle: 135,
		label: 'Down and right',
		row: 3,
		column: 3,
	},
	{ direction: 'down', angle: 180, label: 'Down', row: 3, column: 2 },
	{
		direction: 'downLeft',
		angle: 225,
		label: 'Down and left',
		row: 3,
		column: 1,
	},
	{ direction: 'left', angle: 270, label: 'Left', row: 2, column: 1 },
	{ direction: 'upLeft', angle: 315, label: 'Up and left', row: 1, column: 1 },
];

/**
 * Eight arrows round an empty centre: pick a direction.
 *
 * A radio group, because exactly one direction is always chosen — drawn as a
 * compass because that is what a direction looks like. **One tab stop**: the
 * chosen arrow takes the focus, and the arrow keys turn it — right and down
 * clockwise, left and up anticlockwise — which is the WAI-ARIA radio-group
 * pattern, and also what a reader expects of a dial.
 */
@Component({
	selector: 'syn-direction-picker, div[syn-direction-picker]',
	templateUrl: './direction-picker.html',
	styleUrl: './direction-picker.scss',
	host: {
		role: 'radiogroup',
		'[attr.aria-label]': 'ariaLabel()',
		'[attr.aria-disabled]': 'disabled() || null',
	},
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DirectionPicker {
	readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);

	/** Two-way. */
	readonly value = model<CompassDirection>('right');

	readonly disabled = input(false);

	readonly ariaLabel = input('Direction');

	protected readonly cells = CELLS;

	protected choose(direction: CompassDirection): void {
		if (this.disabled()) return;
		this.value.set(direction);
	}

	protected onKey(event: KeyboardEvent): void {
		const step =
			event.key === 'ArrowRight' || event.key === 'ArrowDown'
				? 1
				: event.key === 'ArrowLeft' || event.key === 'ArrowUp'
					? -1
					: 0;
		if (step === 0 || this.disabled()) return;
		event.preventDefault();

		const now = CELLS.findIndex((cell) => cell.direction === this.value());
		const next = CELLS[(now + step + CELLS.length) % CELLS.length];
		this.value.set(next.direction);
		// The focus follows the choice, as a radio group's does.
		queueMicrotask(() =>
			this.#host.nativeElement
				.querySelector<HTMLElement>(`[data-direction="${next.direction}"]`)
				?.focus(),
		);
	}
}
