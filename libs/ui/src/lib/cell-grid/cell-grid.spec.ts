import { fireEvent, render, screen } from '@testing-library/angular';
import { CellGrid } from './cell-grid';

const setup = async (selected: boolean[] = Array(6).fill(false)) => {
	const changes: (readonly boolean[])[] = [];
	const view = await render(
		`<syn-cell-grid ariaLabel="Cells" [rows]="2" [columns]="3"
			[selected]="selected" (selectedChange)="changed($event)" />`,
		{
			imports: [CellGrid],
			componentProperties: {
				selected,
				changed: (value: readonly boolean[]) => changes.push(value),
			},
		},
	);
	const cells = screen.getAllByRole('gridcell');
	const settle = () => view.fixture.whenStable();
	return { view, cells, changes, settle };
};

describe('CellGrid', () => {
	it('is one grid of rows × columns cells, named by their place', async () => {
		const { cells } = await setup();
		expect(screen.getByRole('grid', { name: 'Cells' })).toHaveAttribute(
			'aria-multiselectable',
			'true',
		);
		expect(screen.getAllByRole('row')).toHaveLength(2);
		expect(cells).toHaveLength(6);
		expect(cells[4]).toHaveAccessibleName('Row 2, column 2');
	});

	it('flips a pressed cell, and a drag carries that state across', async () => {
		const { cells, changes, settle } = await setup();
		fireEvent.pointerDown(cells[0] as HTMLElement, { button: 0 });
		await settle();
		fireEvent.pointerEnter(cells[1] as HTMLElement);
		await settle();
		fireEvent.pointerUp(window);
		fireEvent.pointerEnter(cells[2] as HTMLElement);
		await settle();

		expect(changes.at(-1)).toEqual([true, true, false, false, false, false]);
		expect(cells[1]).toHaveAttribute('aria-selected', 'true');
	});

	it('clears when the drag starts on a chosen cell', async () => {
		const { cells, changes, settle } = await setup([
			true,
			true,
			true,
			false,
			false,
			false,
		]);
		fireEvent.pointerDown(cells[1] as HTMLElement, { button: 0 });
		await settle();
		fireEvent.pointerEnter(cells[2] as HTMLElement);
		await settle();

		expect(changes.at(-1)).toEqual([true, false, false, false, false, false]);
	});

	it('moves a cursor with the arrows and flips with Space', async () => {
		const { changes, settle } = await setup();
		const grid = screen.getByRole('grid');
		grid.focus();
		fireEvent.keyDown(grid, { key: 'ArrowRight' });
		fireEvent.keyDown(grid, { key: 'ArrowDown' });
		fireEvent.keyDown(grid, { key: ' ' });
		await settle();

		expect(changes.at(-1)).toEqual([false, false, false, false, true, false]);
		expect(grid.getAttribute('aria-activedescendant')).toMatch(/-4$/);
	});

	it('carries the cursor cell along with Shift', async () => {
		const { changes, settle } = await setup([
			true,
			false,
			false,
			false,
			false,
			false,
		]);
		const grid = screen.getByRole('grid');
		grid.focus();
		fireEvent.keyDown(grid, { key: 'ArrowRight', shiftKey: true });
		fireEvent.keyDown(grid, { key: 'ArrowRight', shiftKey: true });
		await settle();

		expect(changes.at(-1)).toEqual([true, true, true, false, false, false]);
	});

	it('names cells it is given names for', async () => {
		await render(CellGrid, {
			inputs: { rows: 1, columns: 2, labels: ['W', undefined] },
		});
		expect(screen.getByRole('gridcell', { name: 'W' })).toHaveTextContent('W');
		expect(
			screen.getByRole('gridcell', { name: 'Row 1, column 2' }),
		).toBeInTheDocument();
	});
});
