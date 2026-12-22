import { Component, computed, signal } from '@angular/core';
import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';
import { expect, userEvent, within } from 'storybook/test';
import { Paginator } from './paginator';

/**
 * A consumer, as the paginator expects one: it owns the data and slices it
 * with the two indexes. Nothing here is the paginator's business — which is
 * the point the story makes.
 */
@Component({
	selector: 'syn-paginator-story-host',
	imports: [Paginator],
	template: `
		<ol class="story-list">
			@for (item of visible(); track item) {
				<li>{{ item }}</li>
			}
		</ol>
		<syn-paginator
			[length]="items.length"
			[pageSizeOptions]="options"
			[(pageIndex)]="pageIndex"
			[(pageSize)]="pageSize"
			ariaLabel="Example pages"
		/>
	`,
	styles: `
		.story-list {
			columns: 4;
			margin-block-end: 1rem;
			font-size: 0.875rem;
		}
	`,
})
class PaginatorStoryHost {
	readonly items = Array.from({ length: 187 }, (_, i) => `Picture ${i + 1}`);
	readonly options = [20, 50, 100];
	readonly pageIndex = signal(0);
	readonly pageSize = signal<number | undefined>(undefined);

	protected readonly visible = computed(() => {
		const size = this.pageSize() ?? this.options[0];
		const start = this.pageIndex() * size;
		return this.items.slice(start, start + size);
	});
}

const meta: Meta<Paginator> = {
	component: Paginator,
	title: 'UI library / Paginator',
	decorators: [moduleMetadata({ imports: [PaginatorStoryHost] })],
};
export default meta;

type Story = StoryObj<Paginator>;

/** 187 items at twenty a page — the consumer slices, the paginator counts. */
export const Default: Story = {
	name: 'Paginator default',
	render: () => ({
		template: '<syn-paginator-story-host></syn-paginator-story-host>',
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText('1–20 of 187')).toBeVisible();

		await userEvent.click(canvas.getByRole('button', { name: 'Next page' }));

		await expect(canvas.getByText('21–40 of 187')).toBeVisible();
		await expect(canvas.getByText('Picture 21')).toBeVisible();
	},
};

/** One size on offer: nothing to choose, so no selector. */
export const SingleSize: Story = {
	name: 'Paginator with one page size',
	render: () => ({
		template:
			'<syn-paginator [length]="45" [pageSizeOptions]="[10]" ariaLabel="Short list"></syn-paginator>',
	}),
};

/** Nothing to page through. */
export const Empty: Story = {
	name: 'Paginator with nothing',
	render: () => ({
		template:
			'<syn-paginator [length]="0" ariaLabel="Empty list"></syn-paginator>',
	}),
};
