import { Component, signal } from '@angular/core';
import { type Meta, moduleMetadata, type StoryObj } from '@storybook/angular';
import { expect, userEvent, within } from 'storybook/test';
import { CellGrid } from './cell-grid';

@Component({
	selector: 'syn-cell-grid-story-host',
	imports: [CellGrid],
	template: `
		<syn-cell-grid
			ariaLabel="Keys"
			[rows]="3"
			[columns]="8"
			[labels]="labels"
			[(selected)]="selected"
		></syn-cell-grid>
		<p data-testid="count">{{ count() }} chosen</p>
	`,
})
export class CellGridStoryHost {
	readonly labels = [
		...'QWERTYUI'.split(''),
		...'ASDFGHJK'.split(''),
		...'ZXCVBNM,'.split(''),
	];
	readonly selected = signal<readonly boolean[]>(
		Array.from({ length: 24 }, (_, i) => [1, 8, 9, 10].includes(i)),
	);
	count(): number {
		return this.selected().filter(Boolean).length;
	}
}

const meta: Meta<CellGrid> = {
	component: CellGrid,
	title: 'UI library / CellGrid',
	decorators: [moduleMetadata({ imports: [CellGridStoryHost] })],
};
export default meta;
type Story = StoryObj<CellGrid>;

export const Default: Story = {
	name: 'CellGrid default',
	render: () => ({ template: '<syn-cell-grid-story-host />' }),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole('gridcell', { name: 'W' })).toHaveAttribute(
			'aria-selected',
			'true',
		);
		await expect(canvas.getByTestId('count')).toHaveTextContent('4 chosen');
	},
};

/** From the keyboard: one tab stop, the arrows, Space. */
export const FromTheKeyboard: Story = {
	name: 'CellGrid from the keyboard',
	render: () => ({ template: '<syn-cell-grid-story-host />' }),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		canvas.getByRole('grid', { name: 'Keys' }).focus();
		await userEvent.keyboard('{ArrowRight}{ArrowRight}{ArrowRight} ');
		await expect(canvas.getByRole('gridcell', { name: 'R' })).toHaveAttribute(
			'aria-selected',
			'true',
		);
		await expect(canvas.getByTestId('count')).toHaveTextContent('5 chosen');
	},
};
