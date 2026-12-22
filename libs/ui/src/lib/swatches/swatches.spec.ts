import { render, screen } from '@testing-library/angular';
import { Swatches } from './swatches';

describe('Swatches', () => {
	it('draws one square per colour, in order, painted as given', async () => {
		const { container } = await render(Swatches, {
			inputs: { colours: ['#ff0000', '#00ff00', '#0000ff'] },
		});

		const squares = container.querySelectorAll<HTMLElement>(
			'.syn-swatches__swatch',
		);
		expect([...squares].map((square) => square.style.backgroundColor)).toEqual([
			'rgb(255, 0, 0)',
			'rgb(0, 255, 0)',
			'rgb(0, 0, 255)',
		]);
	});

	it('is one image named by its colours', async () => {
		await render(Swatches, { inputs: { colours: ['#ef285e', '#2391c3'] } });

		expect(
			screen.getByRole('img', { name: 'Colours: #ef285e, #2391c3' }),
		).toBeInTheDocument();
	});

	it('takes a better name when the context has one', async () => {
		await render(Swatches, {
			inputs: { colours: ['#ef285e'], ariaLabel: "Harbour's colours" },
		});

		expect(
			screen.getByRole('img', { name: "Harbour's colours" }),
		).toBeInTheDocument();
	});

	it('hides itself when there is nothing to show', async () => {
		const { fixture } = await render(Swatches, { inputs: { colours: [] } });

		expect(fixture.nativeElement).toHaveAttribute('hidden');
		expect(screen.queryByRole('img')).toBeNull();
	});

	it('also works as an attribute on a span', async () => {
		await render(`<span syn-swatches [colours]="['#123456']"></span>`, {
			imports: [Swatches],
		});

		expect(screen.getByRole('img', { name: 'Colours: #123456' }).tagName).toBe(
			'SPAN',
		);
	});
});
