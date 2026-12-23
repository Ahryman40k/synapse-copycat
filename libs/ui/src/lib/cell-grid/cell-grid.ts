import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	model,
	signal,
} from '@angular/core';

/** Numbers each grid, so its cells' ids are unique on the page. */
let grids = 0;

/**
 * A grid of cells to pick from — one by one, by dragging across them, or
 * from the keyboard.
 *
 * Product-agnostic: it knows rows, columns and which cells are chosen, and
 * nothing of what a cell stands for. A caller can name the cells (`labels`)
 * — the keys of a keyboard — and that is all.
 *
 * - **Pointer:** pressing a cell flips it, and dragging carries that same
 *   state across every cell passed over — a drag selects or clears, never
 *   both.
 * - **Keyboard:** the grid is one tab stop. The arrows move a cursor, Space
 *   or Enter flips the cell under it, Shift with an arrow carries the cursor
 *   cell's state along.
 *
 * `selected` is flat, row by row — `rows × columns` booleans.
 */
@Component({
	selector: 'syn-cell-grid',
	templateUrl: './cell-grid.html',
	styleUrl: './cell-grid.scss',
	host: {
		class: 'syn-cell-grid',
		role: 'grid',
		tabindex: '0',
		'aria-multiselectable': 'true',
		'[attr.aria-label]': 'ariaLabel()',
		'[attr.aria-activedescendant]': 'activeId()',
		'[style.--syn-cell-grid-columns]': 'columns()',
		'(keydown)': 'onKey($event)',
		'(window:pointerup)': 'painting.set(null)',
		'(focus)': 'focused.set(true)',
		'(blur)': 'focused.set(false)',
	},
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CellGrid {
	readonly rows = input(1);
	readonly columns = input(1);
	/** What each cell is called, flat like `selected`. Missing: its place. */
	readonly labels = input<readonly (string | undefined)[]>([]);
	readonly ariaLabel = input<string | undefined>(undefined);

	/** Two-way. `selectedChange` is the change output. */
	readonly selected = model<readonly boolean[]>([]);

	/** The keyboard's cursor, as a flat index. */
	protected readonly cursor = signal(0);
	protected readonly focused = signal(false);
	/** The state a drag is carrying, or null between drags. */
	protected readonly painting = signal<boolean | null>(null);

	readonly #id = `syn-cell-grid-${++grids}`;

	protected readonly grid = computed(() =>
		Array.from({ length: this.rows() }, (_, row) =>
			Array.from({ length: this.columns() }, (_, column) => {
				const index = row * this.columns() + column;
				return {
					index,
					id: `${this.#id}-${index}`,
					label: this.labels()[index] ?? `Row ${row + 1}, column ${column + 1}`,
					short: this.labels()[index] ?? '',
				};
			}),
		),
	);

	protected readonly activeId = computed(() =>
		this.focused() ? `${this.#id}-${this.cursor()}` : null,
	);

	protected isSelected(index: number): boolean {
		return this.selected()[index] === true;
	}

	#set(index: number, value: boolean): void {
		const count = this.rows() * this.columns();
		const next = Array.from({ length: count }, (_, i) => this.isSelected(i));
		if (next[index] === value) return;
		next[index] = value;
		this.selected.set(next);
	}

	protected onPointerDown(event: PointerEvent, index: number): void {
		if (event.button !== 0) return;
		event.preventDefault();
		const value = !this.isSelected(index);
		this.painting.set(value);
		this.cursor.set(index);
		this.#set(index, value);
	}

	protected onPointerEnter(index: number): void {
		const value = this.painting();
		if (value !== null) this.#set(index, value);
	}

	protected onKey(event: KeyboardEvent): void {
		const columns = this.columns();
		const count = this.rows() * columns;
		const here = this.cursor();
		const moves: Record<string, number> = {
			ArrowLeft: here % columns === 0 ? here : here - 1,
			ArrowRight: here % columns === columns - 1 ? here : here + 1,
			ArrowUp: here - columns < 0 ? here : here - columns,
			ArrowDown: here + columns >= count ? here : here + columns,
			Home: here - (here % columns),
			End: here - (here % columns) + columns - 1,
		};
		if (event.key in moves) {
			event.preventDefault();
			const to = moves[event.key] ?? here;
			if (event.shiftKey) this.#set(to, this.isSelected(here));
			this.cursor.set(to);
		} else if (event.key === ' ' || event.key === 'Enter') {
			event.preventDefault();
			this.#set(here, !this.isSelected(here));
		}
	}
}
