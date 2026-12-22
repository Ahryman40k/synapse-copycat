import { signal } from '@angular/core';
import { fireEvent, render, screen } from '@testing-library/angular';
import { Paginator, type PageEvent } from './paginator';

/**
 * A host binding both models two-way, so every test sees what a consumer
 * bound with `[(pageIndex)]` / `[(pageSize)]` would see.
 */
const setup = async ({
	length = 187,
	options = [20, 50, 100] as readonly number[],
	index = 0,
	size = undefined as number | undefined,
} = {}) => {
	const pageIndex = signal(index);
	const pageSize = signal<number | undefined>(size);
	const total = signal(length);
	const events: PageEvent[] = [];

	const rendered = await render(
		`<syn-paginator
			[length]="total()"
			[pageSizeOptions]="options"
			[(pageIndex)]="pageIndex"
			[(pageSize)]="pageSize"
			ariaLabel="Bank pages"
			(page)="events.push($event)"
		/>`,
		{
			imports: [Paginator],
			componentProperties: { pageIndex, pageSize, total, options, events },
		},
	);
	return { ...rendered, pageIndex, pageSize, total, events };
};

const button = (name: string) => screen.getByRole('button', { name });

describe('Paginator', () => {
	it('is a named navigation landmark', async () => {
		await setup();

		expect(
			screen.getByRole('navigation', { name: 'Bank pages' }),
		).toBeVisible();
	});

	it('defaults to the first size on offer', async () => {
		await setup();

		expect(screen.getByText('1–20 of 187')).toBeVisible();
	});

	it('writes a move back into the bound index, and says so', async () => {
		const { fixture, pageIndex, events } = await setup();

		fireEvent.click(button('Next page'));
		fixture.detectChanges();

		expect(pageIndex()).toBe(1);
		expect(screen.getByText('21–40 of 187')).toBeVisible();
		expect(events).toEqual([{ pageIndex: 1, pageSize: 20, length: 187 }]);
	});

	it('follows an index set from outside', async () => {
		const { fixture, pageIndex } = await setup();

		pageIndex.set(9);
		fixture.detectChanges();

		// The last page holds what is left, not a full twenty.
		expect(screen.getByText('181–187 of 187')).toBeVisible();
	});

	it('disables the moves that lead nowhere', async () => {
		const { fixture } = await setup();
		expect(button('First page')).toBeDisabled();
		expect(button('Previous page')).toBeDisabled();
		expect(button('Next page')).toBeEnabled();

		fireEvent.click(button('Last page'));
		fixture.detectChanges();

		expect(button('Next page')).toBeDisabled();
		expect(button('Last page')).toBeDisabled();
		expect(button('First page')).toBeEnabled();
	});

	it('keeps the first item in view when the page size changes', async () => {
		// On item 41 at twenty a page; fifty a page holds 41 on its first page.
		const { fixture, pageIndex, pageSize } = await setup({ index: 2 });

		fireEvent.change(screen.getByRole('combobox', { name: 'Per page' }), {
			target: { value: '50' },
		});
		fixture.detectChanges();

		expect(pageSize()).toBe(50);
		expect(pageIndex()).toBe(0);
		expect(screen.getByText('1–50 of 187')).toBeVisible();
	});

	it('pulls the index back when the length shrinks under it', async () => {
		// The last item of the last page goes away: the reader must land on
		// a page that exists, not on an empty one.
		const { fixture, pageIndex, total } = await setup({ length: 41, index: 2 });
		expect(screen.getByText('41–41 of 41')).toBeVisible();

		total.set(40);
		fixture.detectChanges();
		fixture.detectChanges();

		expect(pageIndex()).toBe(1);
		expect(screen.getByText('21–40 of 40')).toBeVisible();
	});

	it('offers no size to choose when there is only one', async () => {
		await setup({ options: [20] });

		expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
	});

	it('says there is nothing rather than counting from one', async () => {
		await setup({ length: 0 });

		expect(screen.getByText('0 of 0')).toBeVisible();
		expect(button('Next page')).toBeDisabled();
	});
});
