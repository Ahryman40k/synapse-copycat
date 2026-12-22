import { signal } from '@angular/core';
import { fireEvent, render, screen } from '@testing-library/angular';
import { Transport, type TransportStep } from './transport';

const setup = async ({ playing = false, disabled = false } = {}) => {
	const state = signal(playing);
	const steps: TransportStep[] = [];
	const rendered = await render(
		`<syn-transport
			[(playing)]="state"
			[disabled]="disabled"
			ariaLabel="The show"
			(step)="steps.push($event)"
		/>`,
		{
			imports: [Transport],
			componentProperties: { state, disabled, steps },
		},
	);
	return { ...rendered, state, steps };
};

const button = (name: string) => screen.getByRole('button', { name });

describe('Transport', () => {
	it('is a named group of five buttons', async () => {
		await setup();
		expect(screen.getByRole('group', { name: 'The show' })).toBeTruthy();
		expect(screen.getAllByRole('button')).toHaveLength(5);
	});

	it('emits each move, and only moves', async () => {
		const { steps } = await setup();
		for (const name of ['First', 'Previous', 'Next', 'Last']) {
			fireEvent.click(button(name));
		}
		fireEvent.click(button('Play'));
		expect(steps).toEqual(['first', 'previous', 'next', 'last']);
	});

	it('plays and pauses through the model, both ways', async () => {
		const { state, fixture } = await setup();
		expect(button('Play').getAttribute('aria-pressed')).toBe('false');

		fireEvent.click(button('Play'));
		expect(state()).toBe(true);
		expect(button('Play').getAttribute('aria-pressed')).toBe('true');

		state.set(false);
		fixture.detectChanges();
		expect(button('Play').getAttribute('aria-pressed')).toBe('false');
	});

	it('keeps its moves while paused', async () => {
		await setup({ playing: false });
		expect((button('Next') as HTMLButtonElement).disabled).toBe(false);
	});

	it('turns every button off when there is nothing to play', async () => {
		await setup({ disabled: true });
		for (const each of screen.getAllByRole('button')) {
			expect((each as HTMLButtonElement).disabled).toBe(true);
		}
	});
});
