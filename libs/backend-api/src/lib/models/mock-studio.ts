import type { Composition } from './composition';
import type { Mock } from './mock';

/**
 * The studio's library, in memory, for the browser path — the same rules as
 * `studio.rs`: kept by name, a name saved again replaced in place, a nameless
 * one refused. Gone on reload, which is what a browser without a backend can
 * honestly offer.
 */
export function mockStudio(
	saved: Composition[] = [],
): Pick<Mock, 'compositions' | 'save_composition' | 'remove_composition'> {
	let library = [...saved];
	return {
		compositions: () => library,
		save_composition: ({ composition }) => {
			if (!composition.name.trim()) {
				throw new Error('a composition needs a name to be saved');
			}
			library = library.some((kept) => kept.name === composition.name)
				? library.map((kept) =>
						kept.name === composition.name ? composition : kept,
					)
				: [...library, composition];
			return null;
		},
		remove_composition: ({ name }) => {
			library = library.filter((kept) => kept.name !== name);
			return null;
		},
	};
}
