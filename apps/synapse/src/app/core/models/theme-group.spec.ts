import { readThemeGroup, writeThemeGroup } from './theme-group';

const KEY = 'synapse.themeGroup';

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

describe('theme group', () => {
	it('is the first group until one is chosen', () => {
		expect(readThemeGroup(storageOf())).toBeNull();
	});

	it('keeps a choice', () => {
		const storage = storageOf();
		writeThemeGroup(storage, 3);
		expect(readThemeGroup(storage)).toBe(3);
	});

	it('falls back to the first group on anything it does not know', () => {
		expect(readThemeGroup(storageOf({ [KEY]: '"desk"' }))).toBeNull();
		expect(readThemeGroup(storageOf({ [KEY]: '-1' }))).toBeNull();
		expect(readThemeGroup(storageOf({ [KEY]: 'not json' }))).toBeNull();
	});

	it('survives having no storage at all', () => {
		expect(readThemeGroup(undefined)).toBeNull();
		expect(() => writeThemeGroup(undefined, 1)).not.toThrow();
	});
});
