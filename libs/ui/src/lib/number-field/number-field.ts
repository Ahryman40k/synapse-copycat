import {
	booleanAttribute,
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	model,
	numberAttribute,
} from '@angular/core';

/**
 * An exact figure, typed — beside a slider, or alone.
 *
 * A real `<input type="number">`, restyled: the spin buttons, the arrow keys,
 * the numeric keyboard on a phone all come with it. A slider says roughly how
 * much; this says exactly, to the precision `step` allows.
 *
 * `value` changes when the figure is **settled** — Enter, or leaving the
 * field — not on every keystroke: "0." is not a number anyone meant, and
 * sending it to a running device on the way to "0.25" would be. Out of range
 * is brought back into range; something that is not a number puts the last
 * figure back.
 */
@Component({
	selector: 'syn-number-field',
	templateUrl: './number-field.html',
	styleUrl: './number-field.scss',
	host: {
		'[class.syn-number-field--disabled]': 'disabled()',
	},
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NumberField {
	/** Two-way, on a settled figure. `valueChange` is the change output. */
	readonly value = model(0);

	readonly min = input(Number.NEGATIVE_INFINITY, {
		transform: numberAttribute,
	});
	readonly max = input(Number.POSITIVE_INFINITY, {
		transform: numberAttribute,
	});
	/** The precision typed figures keep, and what the arrows add. */
	readonly step = input(0.01, { transform: numberAttribute });

	/** What the figure counts, after it: "s", "per s", "bpm". */
	readonly unit = input('');

	readonly disabled = input(false, { transform: booleanAttribute });

	/** Only needed when the field has no projected label. */
	readonly ariaLabel = input<string | undefined>(undefined);

	/** The figure as shown: no more decimals than the step has. */
	protected readonly shown = computed(() => {
		const decimals = (String(this.step()).split('.')[1] ?? '').length;
		return Number(this.value().toFixed(decimals)).toString();
	});

	/** An unbounded end is no attribute at all, not "Infinity". */
	protected bound(value: number): number | null {
		return Number.isFinite(value) ? value : null;
	}

	protected onChange(event: Event): void {
		const field = event.target as HTMLInputElement;
		const typed = Number.parseFloat(field.value);
		if (!Number.isFinite(typed)) {
			field.value = this.shown();
			return;
		}
		const step = this.step();
		const kept = Math.round(typed / step) * step;
		const settled = Math.min(this.max(), Math.max(this.min(), kept));
		// Written to the element too: a clamped figure equal to the current
		// value changes no binding, and the field would keep showing the typo.
		this.value.set(Number(settled.toFixed(12)));
		field.value = this.shown();
	}
}
