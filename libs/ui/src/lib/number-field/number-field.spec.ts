import { fireEvent, render, screen } from '@testing-library/angular';
import { NumberField } from './number-field';

const setup = async (value = 0.5) => {
	const changes: number[] = [];
	const view = await render(
		`<syn-number-field [value]="value" [min]="0" [max]="2" [step]="0.01"
			unit="per s" (valueChange)="changed($event)">Speed</syn-number-field>`,
		{
			imports: [NumberField],
			componentProperties: {
				value,
				changed: (figure: number) => changes.push(figure),
			},
		},
	);
	const field = screen.getByRole('spinbutton', { name: 'Speed' });
	return { view, field: field as HTMLInputElement, changes };
};

describe('NumberField', () => {
	it('is a labelled number input showing the figure and its unit', async () => {
		const { field } = await setup(0.25);
		expect(field).toHaveValue(0.25);
		expect(field).toHaveAttribute('step', '0.01');
		expect(screen.getByText('per s')).toBeInTheDocument();
	});

	it('settles a typed figure on change, to the step', async () => {
		const { field, changes } = await setup();
		fireEvent.change(field, { target: { value: '0.333' } });
		expect(changes).toEqual([0.33]);
	});

	it('brings a figure out of range back into it', async () => {
		const { field, changes } = await setup();
		fireEvent.change(field, { target: { value: '9' } });
		expect(changes).toEqual([2]);
		expect(field).toHaveValue(2);
	});

	it('puts the last figure back when what was typed is not one', async () => {
		const { field, changes } = await setup(0.5);
		fireEvent.change(field, { target: { value: '' } });
		expect(changes).toEqual([]);
		expect(field).toHaveValue(0.5);
	});
});
