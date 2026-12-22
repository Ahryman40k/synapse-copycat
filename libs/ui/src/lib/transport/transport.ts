import {
	ChangeDetectionStrategy,
	Component,
	input,
	model,
	output,
} from '@angular/core';
import { Button } from '../button/button';

/** Where a transport button asks to go. */
export type TransportStep = 'first' | 'previous' | 'next' | 'last';

/**
 * A player's buttons: first, previous, play or pause, next, last.
 *
 * **It plays nothing.** Like the paginator, it never sees what is being
 * played: `playing` is two-way, and each move is an event the consumer acts
 * on — a slideshow, a playlist, a carousel. What "next" means in a shuffle is
 * the consumer's to decide, not the buttons'.
 *
 * Play and pause are **one button**, as on every player: a pressed-state
 * toggle (`aria-pressed`) whose name stays "Play", so a screen reader hears
 * "Play, toggle button, pressed" rather than a name that changes under it.
 * The moves stay enabled while paused — moving a paused player is ordinary.
 */
@Component({
	selector: 'syn-transport, div[syn-transport]',
	templateUrl: './transport.html',
	styleUrl: './transport.scss',
	imports: [Button],
	host: {
		role: 'group',
		'[attr.aria-label]': 'ariaLabel()',
	},
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Transport {
	/** Two-way. Whether the consumer is playing. */
	readonly playing = model(false);

	/** Nothing to play — every button is off. */
	readonly disabled = input(false);

	readonly ariaLabel = input('Player');

	/** Every move, whichever button made it. Play and pause are not moves. */
	readonly step = output<TransportStep>();

	protected toggle(): void {
		this.playing.set(!this.playing());
	}
}
