import { readCompositor, writeCompositor } from './compositor-choice';

const KEY = 'synapse.compositor';

function storageOf(entries: Record<string, string> = {}): Storage {
	const map = new Map(Object.entries(entries));
	return {
		getItem: (key) => map.get(key) ?? null,
		setItem: (key, value) => void map.set(key, value),
		removeItem: (key) => void map.delete(key),
		clear: () => map.clear(),
		key: () => null,
		get length() {
			return map.size;
		},
	};
}

describe('compositor choice', () => {
	it('detects when nothing was chosen', () => {
		expect(readCompositor(storageOf())).toBeNull();
	});

	it('keeps a choice', () => {
		const storage = storageOf();
		writeCompositor(storage, 'hyprland');
		expect(readCompositor(storage)).toBe('hyprland');
		writeCompositor(storage, null);
		expect(readCompositor(storage)).toBeNull();
	});

	it('falls back to detection on anything it does not know', () => {
		expect(readCompositor(storageOf({ [KEY]: '"gnome"' }))).toBeNull();
		expect(readCompositor(storageOf({ [KEY]: 'not json' }))).toBeNull();
	});

	it('survives having no storage at all', () => {
		expect(readCompositor(undefined)).toBeNull();
		expect(() => writeCompositor(undefined, 'niri')).not.toThrow();
	});
});
