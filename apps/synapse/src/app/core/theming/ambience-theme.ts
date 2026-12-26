import { effect, inject, Injectable } from '@angular/core';
import type { Ambience } from '@synapse-copycat/backend-api';
import { at, composeStrip } from '@synapse-copycat/backend-api';
import { DEFAULT_SOURCE, ThemeService } from '@synapse-copycat/ui';
import { ApplicationStore } from '../stores/application-store';

/**
 * The one colour an ambience contributes to the interface.
 *
 * **Only the colour channel is read, and that is what makes the animated case
 * simple.** The palette takes hue and chroma from this and nothing else —
 * lightness always comes from the tone ladder, which is what keeps text above
 * the contrast floor whatever the hardware reports. Motion and brightness carry
 * only intensity, so a wave of green is still green here, and a pulse does not
 * make the interface breathe. Both are neutralised explicitly below rather than
 * ignored by omission, so the rule is visible in the code.
 *
 * The compositor answers the question rather than a second copy of the same
 * maths: one column, at the start, with nothing dimming it.
 *
 * ⚠️ **A rainbow has no single colour**, and this returns the hue its wheel
 * starts at. Two alternatives were weighed and lost: sampling it live means
 * recomputing an OKLCH palette and rewriting eighteen custom properties every
 * frame, with every border and every label crawling through the spectrum as
 * you read; and averaging the wheel gives grey, which renders as an interface
 * that looks broken rather than colourful.
 */
export function themeSourceOf(ambience: Ambience | undefined): string {
	if (!ambience) return DEFAULT_SOURCE;

	return composeStrip(
		{
			colour: ambience.colour,
			motion: { type: 'none' },
			brightness: { type: 'fixed', level: 1 },
		},
		1,
		at(0),
	)[0];
}

/**
 * Ties the interface's colour to the desktop's accent, or to what one group
 * is showing.
 *
 * Several groups can be running different ambiences at once and only one can
 * drive the palette: **the reader chooses which, on the group's card**; until
 * they do — or once the chosen group is removed — it is the first, in the
 * backend's order, so it is at least stable across a restart.
 *
 * A group following the backgrounds show takes each picture's colours, so
 * choosing it makes the interface follow the show too.
 *
 * It follows a stopped group too: the ambience is a choice the user made, and
 * it does not stop being their choice while the group is idle.
 *
 * **The desktop comes first when it can** (THM-10): if the reader lets the
 * interface follow the desktop and whoever owns its colours lets them be read
 * — DankMaterialShell's dynamic theme — its accent wins. It goes through the
 * same palette as a group's colour, so only its hue and chroma count (APP-1)
 * and every text keeps its contrast.
 *
 * Instantiated by `DefaultLayout` — a root service with an effect and no
 * injector anywhere does nothing at all.
 */
@Injectable({ providedIn: 'root' })
export class AmbienceTheme {
	readonly #store = inject(ApplicationStore);
	readonly #theme = inject(ThemeService);

	constructor() {
		effect(() => {
			const desktop = this.#store.desktopAccent();
			const source = this.#store.themeSource()?.ambience;
			this.#theme.setSource(desktop?.colour ?? themeSourceOf(source));
		});
	}
}
