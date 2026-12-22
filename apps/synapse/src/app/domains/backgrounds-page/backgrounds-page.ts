import { Dialog } from '@angular/cdk/dialog';
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { GroupId } from '@synapse-copycat/backend-api';
import {
	Button,
	Panel,
	Transport,
	type TransportStep,
} from '@synapse-copycat/ui';
import { WallpaperPlaylist } from '../../core/components/wallpaper-playlist/wallpaper-playlist';
import { ApplicationStore } from '../../core/stores/application-store';
import { WallpapersStore } from '../../core/stores/wallpapers-store';
import { ShowOptions } from './show-options/show-options';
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
		Transport,
		WallpaperBank,
		WallpaperPlaylist,
	],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BackgroundsPage {
	readonly #store = inject(ApplicationStore);
	readonly #library = inject(WallpapersStore);
	readonly #dialog = inject(Dialog);

	protected readonly show = this.#library.show;
	/** What the last rotation's wallpaper came to. */
	protected readonly lastWallpaper = computed(
		() => this.#library.show().lastWallpaper,
	);
	protected readonly groups = this.#store.groups;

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

	/** The show's options, in a dialog — see `ShowOptions`. */
	protected openOptions(): void {
		this.#dialog.open(ShowOptions, {
			panelClass: 'syn-dialog-panel',
			ariaLabel: 'Options of the show',
		});
	}

	/** Play is "Rotate the show": the same state, saved with the show. */
	protected onEnabled(enabled: boolean): Promise<void> {
		return this.#library.patch({ enabled });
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
}
