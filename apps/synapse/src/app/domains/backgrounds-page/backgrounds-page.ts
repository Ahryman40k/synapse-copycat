import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
	EVERY_MINUTES,
	FIT_LABELS,
	type Fit,
	type GroupId,
	type Order,
} from '@synapse-copycat/backend-api';
import {
	Button,
	Panel,
	Select,
	SliderComponent,
	SwitchComponent,
	Transport,
	type TransportStep,
} from '@synapse-copycat/ui';
import { WallpaperPlaylist } from '../../core/components/wallpaper-playlist/wallpaper-playlist';
import { ApplicationStore } from '../../core/stores/application-store';
import { WallpapersStore } from '../../core/stores/wallpapers-store';
import { WallpaperBank } from './wallpaper-bank/wallpaper-bank';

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
		Button,
		Panel,
		RouterLink,
		Select,
		SliderComponent,
		SwitchComponent,
		Transport,
		WallpaperBank,
		WallpaperPlaylist,
	],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BackgroundsPage {
	readonly #store = inject(ApplicationStore);
	readonly #library = inject(WallpapersStore);

	protected readonly show = this.#library.show;
	protected readonly bank = this.#library.bank;
	protected readonly optionsOpen = this.#library.optionsOpen;

	protected readonly setters = this.#library.setters;
	/** Only the ones usable here — the list holds every known one. */
	protected readonly foundSetters = computed(() =>
		this.#library.setters().filter((setter) => setter.found),
	);
	/** What the last rotation's wallpaper came to. */
	protected readonly lastWallpaper = computed(
		() => this.#library.show().lastWallpaper,
	);
	protected readonly cache = this.#library.cache;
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
		// the pictures arrive into it. The bank and the show each fetch their
		// own thumbnails.
		void this.#library.load();
	}

	/** Whether a group is fed by this show. */
	protected feeds(id: GroupId): boolean {
		return this.show().targets.includes(id);
	}

	protected toggleOptions(): void {
		this.#library.toggleOptions();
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

	/** A press of the transport. The backend moves the show; see the store. */
	protected onStep(step: TransportStep): Promise<void> {
		return this.#library.step(step);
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
}
