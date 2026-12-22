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
import type { CompositorChoice } from '../../core/models/compositor-choice';
import type { Language } from '../../core/models/language';
import type { Source } from '../../core/models/source';
import { ApplicationStore } from '../../core/stores/application-store';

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
	imports: [LanguagePanel, SourcesPanel, MachinePanel, AboutPanel],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPage {
	readonly #store = inject(ApplicationStore);

	protected readonly language = this.#store.language;
	protected readonly sources = this.#store.sources;
	protected readonly machine = this.#store.machine;
	protected readonly displays = this.#store.displays;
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
