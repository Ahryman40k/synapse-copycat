import {
	CdkDrag,
	type CdkDragDrop,
	CdkDragHandle,
	CdkDropList,
} from '@angular/cdk/drag-drop';
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	ElementRef,
	inject,
	input,
	output,
} from '@angular/core';
import { Button } from '@synapse-copycat/ui';

/** One entry: what it is called and, for a layer, whether it shows. */
export type StackItem = { name: string; visible?: boolean };

/** A move inside the stack, in the stack's own indices (bottom is 0). */
export type StackMove = { from: number; to: number };

/**
 * A stack — the composition's layers, or a layer's effects — **top first**,
 * as every layer editor lists them: what is drawn last is read first.
 *
 * Its indices in and out are the model's, bottom 0; the reversal is this
 * component's business alone. Organism content only: the page names the
 * section and draws its frame.
 *
 * ⚠️ The drag is doubled by the keyboard, always: the grip is a button that
 * takes ↑ and ↓, since neither the CDK nor the platform can drag without a
 * pointer.
 */
@Component({
	selector: 'stack-list',
	templateUrl: './stack-list.html',
	styleUrl: './stack-list.scss',
	imports: [Button, CdkDrag, CdkDragHandle, CdkDropList],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StackList {
	readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);

	readonly items = input.required<readonly StackItem[]>();
	readonly selected = input(0);
	/** What one entry is: "layer", "effect". */
	readonly noun = input('layer');

	readonly choose = output<number>();
	readonly move = output<StackMove>();
	readonly remove = output<number>();
	readonly visibility = output<number>();
	readonly add = output<void>();

	/** Top first, each with its index in the model. */
	protected readonly rows = computed(() =>
		this.items()
			.map((item, index) => ({ ...item, index }))
			.reverse(),
	);

	protected dropped(event: CdkDragDrop<unknown>): void {
		const last = this.items().length - 1;
		if (event.previousIndex === event.currentIndex) return;
		this.move.emit({
			from: last - event.previousIndex,
			to: last - event.currentIndex,
		});
	}

	/** ↑ raises it in the stack — drawn later, over more — and ↓ lowers it. */
	protected onGripKey(event: KeyboardEvent, index: number): void {
		const to =
			event.key === 'ArrowUp'
				? index + 1
				: event.key === 'ArrowDown'
					? index - 1
					: undefined;
		if (to === undefined) return;
		event.preventDefault();
		if (to < 0 || to >= this.items().length) return;
		this.move.emit({ from: index, to });
		// The row re-renders; the grip that moved keeps the focus, so it can be
		// pressed again.
		requestAnimationFrame(() =>
			this.#host.nativeElement
				.querySelector<HTMLElement>(`[data-index="${to}"]`)
				?.focus(),
		);
	}
}
