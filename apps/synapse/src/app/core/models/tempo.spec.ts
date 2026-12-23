import { rainbowColour, still } from '@synapse-copycat/backend-api';
import { cycleSeconds, inTime } from './tempo';

describe('tempo', () => {
	it('lasts a beat at 60 bpm, two beats at 120 bpm in the same second', () => {
		expect(cycleSeconds(60, 1)).toBe(1);
		expect(cycleSeconds(120, 2)).toBe(1);
		expect(cycleSeconds(96, 4)).toBe(2.5);
	});

	it('sets every running cycle to the same length', () => {
		const wave = {
			...still('#ff0000'),
			colour: rainbowColour(0.2, 1),
			motion: {
				type: 'wave',
				lapsPerSecond: 0.3,
				width: 0.2,
				direction: 'right',
			},
		} as const;
		const timed = inTime(wave, 2);
		expect(timed.colour.turnsPerSecond).toBe(0.5);
		expect(timed.motion).toMatchObject({ lapsPerSecond: 0.5, width: 0.2 });
	});

	it('writes a pulse and a twinkle in milliseconds', () => {
		expect(
			inTime(
				{ ...still('#000000'), motion: { type: 'pulse', period: 900 } },
				1.5,
			).motion,
		).toEqual({ type: 'pulse', period: 1500 });
		expect(
			inTime(
				{
					...still('#000000'),
					motion: { type: 'starlight', density: 0.1, twinkle: 800 },
				},
				0.5,
			).motion,
		).toMatchObject({ twinkle: 500 });
	});

	it('does not start what was still', () => {
		const plain = still('#00ff00');
		expect(inTime(plain, 1)).toEqual(plain);
	});
});
