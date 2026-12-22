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
	effect,
	inject,
	untracked,
} from '@angular/core';
import {
	EVERY_MINUTES,
	FIT_LABELS,
	type Fit,
	type GroupId,
	type Listed,
	type Order,
} from '@synapse-copycat/backend-api';
import {
	Button,
	Paginator,
	Panel,
	Select,
	SliderComponent,
	SwitchComponent,
} from '@synapse-copycat/ui';
import { AmbiencePreview } from '../../core/components/ambience-preview/ambience-preview';
import { ApplicationStore } from '../../core/stores/application-store';
import { WallpapersStore } from '../../core/stores/wallpapers-store';

/**
 * Wallpapers, the colours in them, and the groups they drive.
 *
 * ⚠️ **A slideshow, not a picker.** A bank of folders, a *playlist* drawn from
 * it — twenty photographs available, five in the show — a timer, and the groups
 * the colours reach. The rotation itself runs in Rust with no window open: a
 * timer in a component dies when the tab is left, and a slideshow that stops
 * when you look away is not one. This page arranges; it does not tick.
 *
 * Two things it must keep saying out loud, because it cannot do them
 * everywhere:
 *
 * - **The folder picker is native**, so it exists only under Tauri. A browser
 *   cannot open a directory chooser and that is deliberate security, not a gap.
 * - **Not every desktop can have its wallpaper set**, and not every tool honours
 *   every fit. Both are reported rather than assumed — a control that silently
 *   does nothing is the failure this application keeps finding.
 *
 * What reaches `ApplicationStore` is a **palette**, with no idea an image was
 * involved. That is what keeps a second source of colours — a camera, a theme
 * file, one picked off the screen — from being threaded through as a special
 * case.
 */
@Component({
	selector: 'backgrounds-page',
	templateUrl: './backgrounds-page.html',
	styleUrl: './backgrounds-page.scss',
	imports: [
		AmbiencePreview,
		Button,
		CdkDrag,
		CdkDragHandle,
		CdkDropList,
		Paginator,
		Panel,
		Select,
		SliderComponent,
		SwitchComponent,
	],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BackgroundsPage {
	readonly #store = inject(ApplicationStore);
	readonly #library = inject(WallpapersStore);

	protected readonly show = this.#library.show;
	protected readonly bank = this.#library.bank;
	protected readonly entries = this.#library.entries;
	protected readonly available = this.#library.available;

	/** What a large-thumbnail grid reads well in — the paginator's choices. */
	protected readonly pageSizes = [20, 50, 100] as const;

	protected readonly optionsOpen = this.#library.optionsOpen;

	protected readonly bankPageIndex = this.#library.bankPageIndex;
	protected readonly bankPageSize = this.#library.bankPageSize;

	/**
	 * The page of the shelf on screen. The paginator only counts; slicing is
	 * the consumer's job — see `syn-paginator`.
	 */
	protected readonly shelf = computed(() => {
		const size = this.bankPageSize() ?? this.pageSizes[0];
		const start = this.bankPageIndex() * size;
		return this.available().slice(start, start + size);
	});
	protected readonly thumbnails = this.#library.thumbnails;
	protected readonly reading = this.#library.reading;
	protected readonly chosen = this.#library.chosen;
	protected readonly setters = this.#library.setters;
	protected readonly cache = this.#library.cache;
	protected readonly lastSet = this.#library.lastSet;
	protected readonly groups = this.#store.groups;

	protected readonly minutes = EVERY_MINUTES;

	/** The fit modes the tool here can honour, in words. */
	protected readonly fitOptions = computed(() =>
		this.#library
			.fits()
			.map((value) => ({ value, label: FIT_LABELS[value as Fit] ?? value })),
	);

	protected readonly orderOptions = [
		{ value: 'listed', label: 'In the order arranged' },
		{ value: 'shuffle', label: 'Shuffled' },
	];

	constructor() {
		// Read once when the tab opens. Nothing in this call decodes an image —
		// listing a folder is a readdir — so the grid appears immediately and
		// the pictures arrive into it.
		void this.#library.load();

		// ⚠️ `untracked`, or this never settles: `warm` reads the thumbnails it
		// has already got, which would make every arriving picture re-run the
		// effect. The bank is the only thing worth reacting to.
		//
		// The visible page only: two hundred pictures used to mean two hundred
		// decodes before the last tile arrived. Now it is one page's worth, and
		// the next page is fetched when it is turned to.
		//
		// ⚠️ The show as well as the shelf. The bank hides what the show has
		// taken, so a picture in the show is on no page of it — warming the
		// shelf alone left every show entry without a thumbnail after a reload,
		// except the ones added since (they were warmed while still in the
		// bank). The show first: it is the smaller list and the one in view.
		effect(() => {
			const paths = [
				...this.entries()
					.filter((entry) => entry.state === 'present')
					.map((entry) => entry.path),
				...this.shelf().map((listed) => listed.path),
			];
			untracked(() => void this.#library.warm(paths));
		});
	}

	/** What the chosen picture's palette would look like on a device. */
	protected readonly preview = computed(() => {
		const path = this.chosen();
		const colours = this.#library.chosenPalette();
		if (!path || colours.length === 0) return undefined;

		return {
			colour: {
				type: 'palette' as const,
				colours,
				// Held still: this palette is about the picture, and drifting
				// loses the mapping.
				turnsPerSecond: 0,
				// Once across the device: the picture's colours in the picture's
				// order, which is the whole point of extracting them.
				repeats: 1,
				// So a group card can name the photograph instead of counting
				// hex values — and never call it a rainbow.
				origin: { kind: 'wallpaper' as const, path },
			},
			motion: { type: 'none' as const },
			brightness: { type: 'fixed' as const, level: 1 },
		};
	});

	/** The chosen picture's file name, for a heading. */
	protected readonly chosenName = computed(() => {
		const path = this.chosen();
		if (!path) return undefined;
		return this.bank().find((listed) => listed.path === path)?.name ?? path;
	});

	/** Whether a group is fed by this show. */
	protected feeds(id: GroupId): boolean {
		return this.show().targets.includes(id);
	}

	// ── the bank ──────────────────────────────────────────────────────────────

	protected addFolder(): Promise<void> {
		return this.#library.addFolder();
	}

	protected removeFolder(folder: string): Promise<void> {
		return this.#library.removeFolder(folder);
	}

	// ── the playlist ──────────────────────────────────────────────────────────

	protected toggleOptions(): void {
		this.#library.toggleOptions();
	}

	protected onBankPage(index: number): void {
		this.#library.setBankPage(index);
	}

	protected onBankPageSize(size: number | undefined): void {
		this.#library.setBankPageSize(size);
	}

	protected add(listed: Listed): Promise<void> {
		return this.#library.addToPlaylist(listed.path);
	}

	protected drop(path: string): Promise<void> {
		return this.#library.removeFromPlaylist(path);
	}

	/**
	 * ⚠️ Doubled by buttons, always. The CDK has no keyboard equivalent for
	 * dragging and neither does the platform, so an arrangement reachable only
	 * by pointer is not reachable at all for some readers.
	 */
	protected reorder(event: CdkDragDrop<string[]>): Promise<void> {
		return this.#library.reorder(event.previousIndex, event.currentIndex);
	}

	protected moveUp(index: number): Promise<void> {
		return index > 0
			? this.#library.reorder(index, index - 1)
			: Promise.resolve();
	}

	protected moveDown(index: number): Promise<void> {
		const last = this.show().playlist.length - 1;
		return index < last
			? this.#library.reorder(index, index + 1)
			: Promise.resolve();
	}

	// ── the arrangement ───────────────────────────────────────────────────────

	protected onEnabled(enabled: boolean): Promise<void> {
		return this.#library.patch({ enabled });
	}

	protected onMinutes(everyMinutes: number): Promise<void> {
		return this.#library.patch({ everyMinutes: Math.round(everyMinutes) });
	}

	protected onOrder(order: string | undefined): Promise<void> {
		return order
			? this.#library.patch({ order: order as Order })
			: Promise.resolve();
	}

	protected onFit(fit: string | undefined): Promise<void> {
		return fit ? this.#library.patch({ fit: fit as Fit }) : Promise.resolve();
	}

	protected toggleTarget(id: GroupId): Promise<void> {
		const targets = this.feeds(id)
			? this.show().targets.filter((each) => each !== id)
			: [...this.show().targets, id];
		return this.#library.patch({ targets });
	}

	protected onPauseOnBattery(pauseRotation: boolean): Promise<void> {
		return this.#library.patch({
			onBattery: { ...this.show().onBattery, pauseRotation },
		});
	}

	protected onStopEngine(enabled: boolean): Promise<void> {
		return this.#library.patch({
			onBattery: {
				...this.show().onBattery,
				stopEngineBelow: enabled ? 20 : null,
			},
		});
	}

	protected onStopEngineBelow(percent: number): Promise<void> {
		return this.#library.patch({
			onBattery: {
				...this.show().onBattery,
				stopEngineBelow: Math.round(percent),
			},
		});
	}

	// ── acting now ────────────────────────────────────────────────────────────

	protected showNow(): Promise<void> {
		return this.#library.showNow();
	}

	protected clearCache(): Promise<void> {
		return this.#library.clearCache();
	}

	/** How much the thumbnail cache is holding, in words. */
	protected readonly cacheSize = computed(() => {
		const { bytes, files } = this.cache();
		if (files === 0) return 'nothing cached yet';
		const mb = bytes / (1024 * 1024);
		return `${files} thumbnail${files === 1 ? '' : 's'}, ${mb.toFixed(1)} MB`;
	});

	/**
	 * Hand the chosen picture's colours to a group, now.
	 *
	 * ⚠️ The lighting only — the desktop is not changed. Setting a wallpaper is
	 * a separate button, because on a machine where nothing can set one the
	 * colours still work, and doing half of it silently would be worse than
	 * doing half of it out loud.
	 */
	protected async apply(group: GroupId): Promise<void> {
		const ambience = this.preview();
		if (!ambience) return;

		await this.#store.setGroupAmbience(group, ambience);
	}
}
