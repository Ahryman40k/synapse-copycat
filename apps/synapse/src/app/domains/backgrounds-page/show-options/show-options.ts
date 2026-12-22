import { DialogRef } from '@angular/cdk/dialog';
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
} from '@angular/core';
import {
	EVERY_MINUTES,
	FIT_LABELS,
	type Fit,
	type Order,
} from '@synapse-copycat/backend-api';
import {
	Button,
	Select,
	SliderComponent,
	SwitchComponent,
} from '@synapse-copycat/ui';
import { WallpapersStore } from '../../../core/stores/wallpapers-store';

/**
 * The show's options — when it plays, on battery, the thumbnails kept — in a
 * dialog opened from the show's own line.
 *
 * What this machine can set a wallpaper with is not here: the settings page's
 * "Desktop wallpaper" says what was found and lets it be chosen, and the line
 * under the show says when the desktop did not follow. The adapters, desktop
 * by desktop, are explained in the guide (docsite).
 *
 * They configure the rotation, not what it shows, so they are looked for
 * rather than looked at: the page is the bank and the show. A dialog rather
 * than a panel that opens in the page, so the page does not reflow under the
 * reader when they are opened.
 *
 * ⚠️ The thumbnails kept are the bank's as much as the show's — emptying the
 * cache costs both their next look. Here anyway: it is the one setting the
 * bank has, and a second button for it would be furniture.
 */
@Component({
	selector: 'show-options',
	templateUrl: './show-options.html',
	styleUrl: './show-options.scss',
	imports: [Button, Select, SliderComponent, SwitchComponent],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShowOptions {
	readonly #library = inject(WallpapersStore);
	readonly #ref = inject<DialogRef<void>>(DialogRef);

	protected readonly show = this.#library.show;
	protected readonly cache = this.#library.cache;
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

	/** How much the thumbnail cache is holding, in words. */
	protected readonly cacheSize = computed(() => {
		const { bytes, files } = this.cache();
		if (files === 0) return 'nothing cached yet';
		const mb = bytes / (1024 * 1024);
		return `${files} thumbnail${files === 1 ? '' : 's'}, ${mb.toFixed(1)} MB`;
	});

	protected close(): void {
		this.#ref.close();
	}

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

	protected clearCache(): Promise<void> {
		return this.#library.clearCache();
	}
}
