import {
	CdkDrag,
	type CdkDragDrop,
	CdkDragHandle,
	CdkDropList,
} from '@angular/cdk/drag-drop';
import {
	afterRenderEffect,
	ChangeDetectionStrategy,
	Component,
	computed,
	DOCUMENT,
	ElementRef,
	effect,
	inject,
	input,
	signal,
	untracked,
} from '@angular/core';
import type { Entry } from '@synapse-copycat/backend-api';
import { Button, Swatches } from '@synapse-copycat/ui';
import { WallpapersStore } from '../../stores/wallpapers-store';
import { type Framing, framing } from './framing';

/** When the screen cannot be measured — a test, a headless run. */
const DEFAULT_SCREEN_RATIO = 16 / 9;

/**
 * The show: the ordered pictures that actually play, as a row of cards — each
 * with its rank, its name, its picture, its colours, a grip and a close.
 *
 * ⚠️ **Content only, no frame.** No panel and no heading — whoever places it
 * names it. The backgrounds page puts it under "The show"; a floating panel
 * elsewhere can put it under something else, or under nothing.
 *
 * Self-contained apart from that: it reads `WallpapersStore` and fetches its
 * own thumbnails, so it shows the same thing wherever it is put. It does not
 * load the store — the host does, once, as the backgrounds page does.
 */
@Component({
	selector: 'wallpaper-playlist',
	templateUrl: './wallpaper-playlist.html',
	styleUrl: './wallpaper-playlist.scss',
	imports: [Button, CdkDrag, CdkDragHandle, CdkDropList, Swatches],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		// Every card is sized from this, so they are all the same size.
		'[style.--wallpaper-playlist-screen-ratio]': 'ratio()',
	},
})
export class WallpaperPlaylist {
	readonly #library = inject(WallpapersStore);
	readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
	readonly #document = inject(DOCUMENT);

	protected readonly entries = this.#library.entries;
	protected readonly thumbnails = this.#library.thumbnails;
	protected readonly palettes = this.#library.palettes;

	/**
	 * The picture on the desktop — the one whose colours the show's groups
	 * are playing. Its card is marked, for the eye and for `aria-current`.
	 */
	protected readonly playing = this.#library.playing;

	/** A show switched off has stopped on its picture, not left it. */
	protected readonly nowLabel = computed(() =>
		this.#library.show().enabled ? '▶ Now showing' : 'Last shown',
	);

	/**
	 * The screen's shape, width over height. Measured from the screen the
	 * window is on unless given — a story shows a 32:9 one on any monitor.
	 *
	 * ⚠️ The screen, not the window: the wallpaper fills the monitor whatever
	 * size this window is.
	 */
	readonly screenRatio = input<number | undefined>(undefined);

	readonly #measured = (() => {
		const screen = inject(DOCUMENT).defaultView?.screen;
		return screen?.width && screen.height
			? screen.width / screen.height
			: DEFAULT_SCREEN_RATIO;
	})();

	protected readonly ratio = computed(
		() => this.screenRatio() ?? this.#measured,
	);

	/** Each picture's shape, learnt from its thumbnail once it has loaded. */
	readonly #shapes = signal<Record<string, number>>({});

	protected onPreviewLoad(path: string, event: Event): void {
		const image = event.target as HTMLImageElement;
		if (!image.naturalWidth || !image.naturalHeight) return;
		const ratio = image.naturalWidth / image.naturalHeight;
		this.#shapes.update((shapes) => ({ ...shapes, [path]: ratio }));
	}

	/** How each picture is drawn, by path — follows the show's Fit setting. */
	protected readonly framings = computed(() => {
		const fit = this.#library.show().fit;
		const shapes = this.#shapes();
		const screen = this.ratio();
		return Object.fromEntries(
			this.entries().map((entry) => [
				entry.path,
				framing(fit, shapes[entry.path], screen),
			]),
		) as Record<string, Framing>;
	});

	constructor() {
		// ⚠️ Its own thumbnails, not the bank's. The bank hides what the show has
		// taken, so a picture here is on no page of it: warming only the bank
		// left every row without its picture after a reload. The palettes need
		// no such effect — the store fetches one for every picture of the show.
		//
		// `untracked`, or this never settles: `warm` reads the thumbnails it
		// already has, and every arriving one would re-run the effect.
		effect(() => {
			const paths = this.entries()
				.filter((entry) => entry.state === 'present')
				.map((entry) => entry.path);
			untracked(() => void this.#library.warm(paths));
		});

		// The card playing stays in sight. A move of the transport, a rotation
		// or a click can land on a card scrolled out of the row; the row then
		// scrolls to it — only as far as needed, and never the page up or down.
		// After the render, so the card is marked and placed before it is
		// looked for.
		afterRenderEffect(() => {
			if (!this.playing()) return;
			const card = this.#host.nativeElement.querySelector<HTMLElement>(
				'.wallpaper-playlist__entry--playing',
			);
			const still = this.#document.defaultView?.matchMedia?.(
				'(prefers-reduced-motion: reduce)',
			).matches;
			// Absent where nothing is laid out — jsdom.
			card?.scrollIntoView?.({
				block: 'nearest',
				inline: 'nearest',
				behavior: still ? 'auto' : 'smooth',
			});
		});
	}

	/** What a card is called: its name, or the file a missing one points at. */
	protected title(entry: Entry): string {
		return entry.state === 'present'
			? entry.name
			: (entry.path.split('/').pop() ?? entry.path);
	}

	/**
	 * The keyboard half of the drag, on the grip: ← moves the card earlier,
	 * → later. The grip keeps the focus across the move, so it can be pressed
	 * again — the row re-renders, and a focused element that the list moves
	 * loses its focus in some engines.
	 */
	protected async onGripKey(
		event: KeyboardEvent,
		index: number,
		path: string,
	): Promise<void> {
		const move =
			event.key === 'ArrowLeft'
				? this.moveUp(index)
				: event.key === 'ArrowRight'
					? this.moveDown(index)
					: undefined;
		if (!move) return;

		event.preventDefault();
		await move;
		requestAnimationFrame(() =>
			[
				...this.#host.nativeElement.querySelectorAll<HTMLElement>(
					'.wallpaper-playlist__grip',
				),
			]
				.find((grip) => grip.dataset['path'] === path)
				?.focus(),
		);
	}

	/** Play this picture now — the transport's move, to a picture. */
	protected play(path: string): Promise<void> {
		return this.#library.play(path);
	}

	protected drop(path: string): Promise<void> {
		return this.#library.removeFromPlaylist(path);
	}

	/**
	 * ⚠️ Doubled by the keyboard, always — see `onGripKey`. The CDK has no
	 * keyboard equivalent for dragging and neither does the platform, so an
	 * arrangement reachable only by pointer is not reachable at all for some.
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
		const last = this.entries().length - 1;
		return index < last
			? this.#library.reorder(index, index + 1)
			: Promise.resolve();
	}
}
