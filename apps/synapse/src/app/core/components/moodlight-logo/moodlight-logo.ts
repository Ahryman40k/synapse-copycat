import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * The Moodlight mark — a sun setting behind a desk — painted by the theme, so
 * it takes the colour of the lights like the rest of the interface.
 */
@Component({
	selector: 'moodlight-logo',
	templateUrl: './moodlight-logo.html',
	styleUrl: './moodlight-logo.scss',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MoodlightLogo {}
