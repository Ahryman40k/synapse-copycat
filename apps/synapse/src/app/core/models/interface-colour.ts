import { picklist, safeParse } from 'valibot';

/**
 * Where this window takes its colour from: the **desktop**'s accent, when
 * whoever owns the desktop's colours lets it be read (THM-10), or a lighting
 * **group**'s (APP-8).
 *
 * `desktop` by default: when a shell already turns every wallpaper into a
 * scheme, a window in another colour is the one thing on screen that does not
 * match. Without a readable accent the group's colour is used whatever this
 * says — the store resolves it, not this.
 */
export const INTERFACE_COLOURS = ['desktop', 'group'] as const;
export type InterfaceColour = (typeof INTERFACE_COLOURS)[number];

const STORAGE_KEY = 'synapse.interfaceColour';

const Saved = picklist(INTERFACE_COLOURS);

/** Parsed, not cast (root AGENTS.md §6): anything odd means the desktop. */
export function readInterfaceColour(
	storage: Storage | undefined,
): InterfaceColour {
	const saved = storage?.getItem(STORAGE_KEY);
	if (!saved) return 'desktop';
	try {
		const parsed = safeParse(Saved, JSON.parse(saved));
		return parsed.success ? parsed.output : 'desktop';
	} catch {
		return 'desktop';
	}
}

/** Save it. Failure is ignored: a preference is not worth an error dialog. */
export function writeInterfaceColour(
	storage: Storage | undefined,
	choice: InterfaceColour,
): void {
	try {
		storage?.setItem(STORAGE_KEY, JSON.stringify(choice));
	} catch {
		// Private browsing, a full quota — the choice lasts the session.
	}
}
