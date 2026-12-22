import { keyPosition } from './key-matrix';

describe('key matrix', () => {
	// The same keys and cells are asserted in `src-tauri/src/input/keymap.rs`.
	it('puts the landmarks where the hardware map does', () => {
		expect(keyPosition('Escape')).toEqual([0, 1]);
		expect(keyPosition('F1')).toEqual([0, 3]);
		expect(keyPosition('F12')).toEqual([0, 14]);
		expect(keyPosition('Digit1')).toEqual([1, 2]);
		expect(keyPosition('KeyQ')).toEqual([2, 2]);
		expect(keyPosition('KeyA')).toEqual([3, 2]);
		expect(keyPosition('KeyZ')).toEqual([4, 3]);
		expect(keyPosition('Space')).toEqual([5, 7]);
		expect(keyPosition('ArrowUp')).toEqual([4, 16]);
		expect(keyPosition('NumpadEnter')).toEqual([4, 21]);
	});

	it('has no place for a key the board lacks', () => {
		expect(keyPosition('MediaPlayPause')).toBeUndefined();
	});
});
