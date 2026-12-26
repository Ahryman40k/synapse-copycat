import { readInterfaceColour, writeInterfaceColour } from './interface-colour';

const KEY = 'synapse.interfaceColour';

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

describe('interface colour', () => {
	it('follows the desktop until told otherwise', () => {
		expect(readInterfaceColour(storageOf())).toBe('desktop');
	});

	it('keeps a choice', () => {
		const storage = storageOf();
		writeInterfaceColour(storage, 'group');
		expect(readInterfaceColour(storage)).toBe('group');
	});

	it('falls back to the desktop on anything it does not know', () => {
		expect(readInterfaceColour(storageOf({ [KEY]: '"wallpaper"' }))).toBe(
			'desktop',
		);
		expect(readInterfaceColour(storageOf({ [KEY]: 'not json' }))).toBe(
			'desktop',
		);
	});

	it('survives having no storage at all', () => {
		expect(readInterfaceColour(undefined)).toBe('desktop');
		expect(() => writeInterfaceColour(undefined, 'group')).not.toThrow();
	});
});
