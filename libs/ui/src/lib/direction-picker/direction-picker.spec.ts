import { signal } from '@angular/core';
import { fireEvent, render, screen } from '@testing-library/angular';
import { type CompassDirection, DirectionPicker } from './direction-picker';

const setup = async ({
	start = 'right' as CompassDirection,
	disabled = false,
} = {}) => {
	const value = signal<CompassDirection>(start);
	const rendered = await render(
		`<syn-direction-picker [(value)]="value" [disabled]="disabled" ariaLabel="Wave direction" />`,
		{ imports: [DirectionPicker], componentProperties: { value, disabled } },
	);
	return { ...rendered, value };
};

const radio = (name: string) => screen.getByRole('radio', { name });

describe('DirectionPicker', () => {
	it('is a named radio group of eight directions', async () => {
		await setup();
		expect(
			screen.getByRole('radiogroup', { name: 'Wave direction' }),
		).toBeTruthy();
		expect(screen.getAllByRole('radio')).toHaveLength(8);
	});

	it('marks the chosen one, and only it, as checked and tabbable', async () => {
		await setup({ start: 'down' });
		expect(radio('Down').getAttribute('aria-checked')).toBe('true');
		expect(radio('Down').getAttribute('tabindex')).toBe('0');
		expect(radio('Up').getAttribute('aria-checked')).toBe('false');
		expect(radio('Up').getAttribute('tabindex')).toBe('-1');
	});

	it('chooses by click, two-way', async () => {
		const { value, fixture } = await setup();
		fireEvent.click(radio('Up and left'));
		expect(value()).toBe('upLeft');

		value.set('downRight');
		fixture.detectChanges();
		expect(radio('Down and right').getAttribute('aria-checked')).toBe('true');
	});

	it('turns with the arrow keys, clockwise and back, wrapping', async () => {
		const { value } = await setup({ start: 'upLeft' });
		fireEvent.keyDown(radio('Up and left'), { key: 'ArrowRight' });
		expect(value()).toBe('up');
		fireEvent.keyDown(radio('Up'), { key: 'ArrowUp' });
		expect(value()).toBe('upLeft');
	});

	it('does nothing when disabled', async () => {
		const { value } = await setup({ disabled: true });
		fireEvent.click(radio('Up'));
		expect(value()).toBe('right');
	});
});
