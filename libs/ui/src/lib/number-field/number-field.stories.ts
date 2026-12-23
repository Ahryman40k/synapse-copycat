import { Component, signal } from '@angular/core';
import { type Meta, moduleMetadata, type StoryObj } from '@storybook/angular';
import { expect, userEvent, within } from 'storybook/test';
import { NumberField } from './number-field';

@Component({
	selector: 'syn-number-field-story-host',
	imports: [NumberField],
	template: `
		<syn-number-field [(value)]="speed" [min]="0" [max]="4" [step]="0.01" unit="per s">
			Wave speed
		</syn-number-field>
		<p data-testid="speed">{{ speed() }}</p>
	`,
})
export class NumberFieldStoryHost {
	readonly speed = signal(0.5);
}

const meta: Meta<NumberField> = {
	component: NumberField,
	title: 'UI library / NumberField',
	decorators: [moduleMetadata({ imports: [NumberFieldStoryHost] })],
};
export default meta;
type Story = StoryObj<NumberField>;

export const Default: Story = {
	name: 'NumberField default',
	render: () => ({ template: '<syn-number-field-story-host />' }),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const field = canvas.getByRole('spinbutton', { name: 'Wave speed' });
		await userEvent.clear(field);
		await userEvent.type(field, '0.375{Enter}');
		await userEvent.tab();
		await expect(canvas.getByTestId('speed')).toHaveTextContent('0.38');
	},
};
