import {
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	input,
	model,
	output,
} from '@angular/core';
import { Button } from '../button/button';
import { Select, type SelectOption } from '../select/select';

/** What `page` emits: where the reader is now, and how much there is. */
export type PageEvent = {
	pageIndex: number;
	pageSize: number;
	length: number;
};

/**
 * Page numbers, and nothing else.
 *
 * Modelled on Angular Material's `mat-paginator`, and for its best idea: **the
 * paginator never sees the data.** It turns a length and a page size into page
 * indexes, and the consumer slices its own list —
 * `items.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize)`. That is
 * what keeps it small and lets one component serve a grid of tiles, a table
 * or a list alike.
 *
 * `pageSizeOptions` is an input because each context wants different sizes: a
 * grid of large thumbnails reads well in twenties, a list of names in
 * hundreds. With a single option the size selector is not shown — there is
 * nothing to choose.
 *
 * The index is kept honest: when the length shrinks under it — the last item
 * of the last page goes away — the model is pulled back to the last page that
 * exists, so a consumer bound with `[(pageIndex)]` never slices an empty page.
 */
@Component({
	selector: 'syn-paginator, nav[syn-paginator]',
	templateUrl: './paginator.html',
	styleUrl: './paginator.scss',
	imports: [Button, Select],
	host: {
		role: 'navigation',
		'[attr.aria-label]': 'ariaLabel()',
	},
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Paginator {
	/** How many items there are in total. */
	readonly length = input.required<number>();

	/** The page sizes on offer, in order. The first is the default. */
	readonly pageSizeOptions = input<readonly number[]>([10, 25, 50]);

	/** Two-way. Zero-based, like Material's. */
	readonly pageIndex = model(0);

	/**
	 * Two-way. Unset means the first of `pageSizeOptions` — so a consumer that
	 * only binds the options gets a sensible size without repeating it.
	 */
	readonly pageSize = model<number | undefined>(undefined);

	readonly ariaLabel = input('Pages');

	/** Every move, whichever control made it. */
	readonly page = output<PageEvent>();

	protected readonly size = computed(
		() => this.pageSize() ?? this.pageSizeOptions()[0] ?? 10,
	);

	protected readonly pageCount = computed(() =>
		Math.max(1, Math.ceil(this.length() / this.size())),
	);

	protected readonly isFirst = computed(() => this.pageIndex() <= 0);
	protected readonly isLast = computed(
		() => this.pageIndex() >= this.pageCount() - 1,
	);

	/** "21–40 of 187" — the range a reader can check against what they see. */
	protected readonly range = computed(() => {
		const length = this.length();
		if (length === 0) return '0 of 0';
		const start = this.pageIndex() * this.size();
		const end = Math.min(start + this.size(), length);
		return `${start + 1}–${end} of ${length}`;
	});

	protected readonly sizeOptions = computed<SelectOption[]>(() =>
		this.pageSizeOptions().map((each) => ({
			value: String(each),
			label: String(each),
		})),
	);

	constructor() {
		// The length can shrink under the reader. Pull the index back to the
		// last page that exists rather than leave them on an empty one.
		effect(() => {
			const last = this.pageCount() - 1;
			if (this.pageIndex() > last) this.pageIndex.set(last);
		});
	}

	protected first(): void {
		this.#go(0);
	}

	protected previous(): void {
		this.#go(this.pageIndex() - 1);
	}

	protected next(): void {
		this.#go(this.pageIndex() + 1);
	}

	protected last(): void {
		this.#go(this.pageCount() - 1);
	}

	/**
	 * A new page size keeps the first item on screen where it was: from item
	 * 41 at twenty a page to fifty a page lands on the page holding 41, not
	 * back on the first. That is Material's behaviour, and the one that does
	 * not lose the reader's place.
	 */
	protected onSize(value: string | undefined): void {
		const size = Number(value);
		if (!Number.isInteger(size) || size <= 0) return;

		const firstShown = this.pageIndex() * this.size();
		this.pageSize.set(size);
		this.#go(Math.floor(firstShown / size));
	}

	#emit(): void {
		this.page.emit({
			pageIndex: this.pageIndex(),
			pageSize: this.size(),
			length: this.length(),
		});
	}

	#go(index: number): void {
		const bounded = Math.min(Math.max(index, 0), this.pageCount() - 1);
		this.pageIndex.set(bounded);
		this.#emit();
	}
}
