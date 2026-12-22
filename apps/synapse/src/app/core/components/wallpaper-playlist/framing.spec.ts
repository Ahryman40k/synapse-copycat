import { framing } from './framing';

const WIDE = 32 / 9;
const USUAL = 16 / 9;

describe('framing', () => {
	it('frames nothing when the picture is the screen’s shape', () => {
		expect(framing('fill', WIDE, WIDE)).toEqual({ objectFit: 'contain' });
	});

	it('keeps the middle of a picture wider than the screen, and loses its sides', () => {
		// A 32:9 picture on a 16:9 screen: half its width is kept.
		const { frame } = framing('fill', WIDE, USUAL);
		expect(frame?.width).toBeCloseTo(0.5);
		expect(frame?.height).toBeCloseTo(0.5);
	});

	it('keeps the middle of a picture taller than the screen, and loses top and bottom', () => {
		// A 16:9 picture on a 32:9 screen: drawn full height, half its height kept.
		const { frame } = framing('fill', USUAL, WIDE);
		expect(frame?.width).toBeCloseTo(0.5);
		expect(frame?.height).toBeCloseTo(0.5);
	});

	it('always frames a screen-shaped window', () => {
		// Whatever is kept has the screen's proportions — it is the screen.
		for (const [image, screen] of [
			[4 / 3, WIDE],
			[WIDE, 4 / 3],
			[9 / 16, USUAL],
		]) {
			const { frame = { width: 0, height: 1 } } = framing(
				'fill',
				image,
				screen,
			);
			const box = { width: screen, height: 1 };
			expect(
				(frame.width * box.width) / (frame.height * box.height),
			).toBeCloseTo(screen);
		}
	});

	it('shows the bars of a picture fitted inside, with nothing lost', () => {
		expect(framing('contain', USUAL, WIDE)).toEqual({ objectFit: 'contain' });
	});

	it('stretches when stretched', () => {
		expect(framing('stretch', USUAL, WIDE)).toEqual({ objectFit: 'fill' });
	});

	it('waits for the picture’s shape before framing anything', () => {
		expect(framing('fill', undefined, WIDE)).toEqual({ objectFit: 'contain' });
	});

	it('shows centred and tiled pictures whole — a thumbnail cannot say their size', () => {
		expect(framing('centre', USUAL, WIDE)).toEqual({ objectFit: 'contain' });
		expect(framing('tile', USUAL, WIDE)).toEqual({ objectFit: 'contain' });
	});
});
