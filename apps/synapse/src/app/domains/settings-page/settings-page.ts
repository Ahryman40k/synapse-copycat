import {
	ChangeDetectionStrategy,
	Component,
	computed,
	inject,
} from '@angular/core';
import { AboutPanel } from '../../core/components/about-panel/about-panel';
import { LanguagePanel } from '../../core/components/language-panel/language-panel';
import { MachinePanel } from '../../core/components/machine-panel/machine-panel';
import { SourcesPanel } from '../../core/components/sources-panel/sources-panel';
import type { InterfaceColour } from '../../core/models/interface-colour';
import { ThemingPanel } from '../../core/components/theming-panel/theming-panel';
import { WallpaperSetterPanel } from '../../core/components/wallpaper-setter-panel/wallpaper-setter-panel';
import type { SetterChoice } from '@synapse-copycat/backend-api';
import { Panel } from '@synapse-copycat/ui';
import type { CompositorChoice } from '../../core/models/compositor-choice';
import type { Language } from '../../core/models/language';
import type { Source } from '../../core/models/source';
import { ApplicationStore } from '../../core/stores/application-store';
import { WallpapersStore } from '../../core/stores/wallpapers-store';

/**
 * The application's own settings, as opposed to a device's.
 *
 * No page bar: a bar exists to choose between sections, and there is one page
 * here. Adding one for a single tab would be furniture.
 */
@Component({
	selector: 'settings-page',
	templateUrl: './settings-page.html',
	styleUrl: './settings-page.scss',
	imports: [
		LanguagePanel,
		SourcesPanel,
		MachinePanel,
		Panel,
		ThemingPanel,
		WallpaperSetterPanel,
		AboutPanel,
	],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPage {
	readonly #store = inject(ApplicationStore);
	readonly #library = inject(WallpapersStore);

	/** How the wallpaper is set — the show's, since the rotation reads it. */
	protected readonly setters = this.#library.setters;
	protected readonly setterChoice = computed(() => this.#library.show().setter);

	constructor() {
		// The show and the setters, read on the way in: the choice is saved
		// with the show, and a settings page opened first must not save an
		// empty show over the real one.
		void this.#library.load();
	}

	protected onSetterChange(choice: SetterChoice): void {
		void this.#library.setSetter(choice);
	}

	protected readonly language = this.#store.language;
	protected readonly sources = this.#store.sources;
	protected readonly machine = this.#store.machine;
	protected readonly displays = this.#store.displays;
	protected readonly inputStatus = this.#store.inputStatus;
	protected readonly theming = this.#store.theming;
	protected readonly interfaceColour = this.#store.interfaceColour;

	protected onInterfaceColour(choice: InterfaceColour): void {
		this.#store.setInterfaceColour(choice);
	}
	protected readonly compositor = this.#store.compositor;

	/** What discovery already holds — Twinkly is built in, nothing to ask. */
	protected readonly twinkly = computed(() => ({
		enabled: this.#store.sources().twinkly,
		found: this.#store.discovered().length,
	}));

	protected onLanguageChange(language: Language): void {
		this.#store.setLanguage(language);
	}

	protected onCompositorChange(compositor: CompositorChoice): void {
		void this.#store.setCompositor(compositor);
	}

	protected onSourceChange(change: { source: Source; enabled: boolean }): void {
		this.#store.setSource(change.source, change.enabled);
	}
}
