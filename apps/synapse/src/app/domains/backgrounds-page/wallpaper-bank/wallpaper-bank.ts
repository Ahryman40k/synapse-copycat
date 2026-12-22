import {
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	inject,
	untracked,
} from '@angular/core';
import type { Listed } from '@synapse-copycat/backend-api';
import { Button, Paginator } from '@synapse-copycat/ui';
import { WallpapersStore } from '../../../core/stores/wallpapers-store';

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

	/** What a large-thumbnail grid reads well in — the paginator's choices. */
	protected readonly pageSizes = [20, 50, 100] as const;

	protected readonly pageIndex = this.#library.bankPageIndex;
	protected readonly pageSize = this.#library.bankPageSize;

	/**
	 * The page of the shelf on screen. The paginator only counts; slicing is
	 * the consumer's job — see `syn-paginator`.
	 */
	protected readonly shelf = computed(() => {
		const size = this.pageSize() ?? this.pageSizes[0];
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

	protected onPageSize(size: number | undefined): void {
		this.#library.setBankPageSize(size);
	}
}
