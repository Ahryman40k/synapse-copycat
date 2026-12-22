import {
	ChangeDetectionStrategy,
	Component,
	computed,
	ElementRef,
	effect,
	inject,
	signal,
	untracked,
	viewChild,
} from '@angular/core';
import type { Listed } from '@synapse-copycat/backend-api';
import { Button, Paginator } from '@synapse-copycat/ui';
import { WallpapersStore } from '../../../core/stores/wallpapers-store';

/** Rows per page of the bank. */
const ROWS = 3;

/** Tiles per row before the grid has been measured. */
const DEFAULT_COLUMNS = 4;

/**
 * The bank: the folders, and the pictures in them the show has not taken.
 *
 * ⚠️ **Content only, no frame.** No panel and no heading — the page names it
 * "The bank" and draws the box around it.
 *
 * Nothing here is arranged: this is what is available. A picture that joins
 * the show leaves the grid, because the same image in two places reads as two
 * different images, and comes back the moment it leaves the show.
 */
@Component({
	selector: 'wallpaper-bank',
	templateUrl: './wallpaper-bank.html',
	styleUrl: './wallpaper-bank.scss',
	imports: [Button, Paginator],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WallpaperBank {
	readonly #library = inject(WallpapersStore);

	protected readonly show = this.#library.show;
	protected readonly bank = this.#library.bank;
	protected readonly available = this.#library.available;
	protected readonly thumbnails = this.#library.thumbnails;
	protected readonly reading = this.#library.reading;

	protected readonly pageIndex = this.#library.bankPageIndex;

	// `private`, not `#`: a query cannot be an ES private field.
	private readonly grid = viewChild<ElementRef<HTMLElement>>('grid');

	/**
	 * How many tiles a row of the grid holds at the width it has now. The grid
	 * decides (`auto-fill`); this reads what it decided. Until it is measured —
	 * or where nothing is laid out, as in jsdom — a typical four.
	 */
	readonly #columns = signal(DEFAULT_COLUMNS);

	/**
	 * A page is whole rows: a fixed count left a ragged last row whose length
	 * depended on the window's width. The width changes the count, never the
	 * shape.
	 */
	protected readonly pageSize = computed(() => this.#columns() * ROWS);
	protected readonly pageSizes = computed(() => [this.pageSize()]);

	/**
	 * The page of the shelf on screen. The paginator only counts; slicing is
	 * the consumer's job — see `syn-paginator`.
	 */
	protected readonly shelf = computed(() => {
		const size = this.pageSize();
		const start = this.pageIndex() * size;
		return this.available().slice(start, start + size);
	});

	constructor() {
		// The visible page only: two hundred pictures used to mean two hundred
		// decodes before the last tile arrived. Now it is one page's worth, and
		// the next page is fetched when it is turned to.
		//
		// ⚠️ `untracked`, or this never settles: `warm` reads the thumbnails it
		// already has, and every arriving one would re-run the effect.
		effect(() => {
			const paths = this.shelf().map((listed) => listed.path);
			untracked(() => void this.#library.warm(paths));
		});

		// Count the columns, and again whenever the grid's width changes.
		effect((onCleanup) => {
			const grid = this.grid()?.nativeElement;
			if (!grid || typeof ResizeObserver === 'undefined') return;
			const count = () => {
				// The computed tracks are lengths in px, one per column.
				const columns = getComputedStyle(grid)
					.gridTemplateColumns.split(' ')
					.filter((track) => track.endsWith('px')).length;
				if (columns > 0) this.#columns.set(columns);
			};
			const observer = new ResizeObserver(count);
			observer.observe(grid);
			onCleanup(() => observer.disconnect());
		});

		// A new page size keeps the reader where they were: on the page that
		// holds the first picture they had in front of them.
		let previous = this.pageSize();
		effect(() => {
			const size = this.pageSize();
			if (size === previous) return;
			const first = untracked(this.pageIndex) * previous;
			previous = size;
			untracked(() => this.#library.setBankPage(Math.floor(first / size)));
		});
	}

	protected addFolder(): Promise<void> {
		return this.#library.addFolder();
	}

	protected removeFolder(folder: string): Promise<void> {
		return this.#library.removeFolder(folder);
	}

	protected add(listed: Listed): Promise<void> {
		return this.#library.addToPlaylist(listed.path);
	}

	protected onPage(index: number): void {
		this.#library.setBankPage(index);
	}
}
