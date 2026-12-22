import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
} from '@angular/core';

/**
 * A strip of colours, read as one thing.
 *
 * A palette is looked at, not operated: this is a picture of colours, so the
 * strip is one `role="img"` with every value in its name, rather than five
 * squares a screen reader would step through one by one with nothing to say
 * about each.
 *
 * The colours are data, not theme — whatever the caller hands in is painted
 * as it is. Only the frame around them comes from the theme.
 */
@Component({
	selector: 'syn-swatches, span[syn-swatches]',
	template: `
		@for (colour of colours(); track $index) {
			<span class="syn-swatches__swatch" [style.background-color]="colour"></span>
		}
	`,
	styleUrl: './swatches.scss',
	host: {
		class: 'syn-swatches',
		role: 'img',
		'[attr.aria-label]': 'label()',
		'[attr.hidden]': 'colours().length ? null : ""',
	},
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Swatches {
	/** The colours, in order — any CSS colour, `#rrggbb` in practice. */
	readonly colours = input<readonly string[]>([]);

	/**
	 * What the strip is called. Defaults to the values themselves, which is
	 * the only description a palette has; pass a name when the context gives
	 * a better one ("Harbour at dusk's colours").
	 */
	readonly ariaLabel = input<string | undefined>(undefined);

	protected readonly label = computed(
		() => this.ariaLabel() ?? `Colours: ${this.colours().join(', ')}`,
	);
}
