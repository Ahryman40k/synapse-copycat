import type { GroupId } from '@synapse-copycat/backend-api';
import { integer, minValue, nullable, number, pipe, safeParse } from 'valibot';

/**
 * Which group's colour the interface takes — `null` for the first one.
 *
 * A preference of this window, not of the lighting: the backend never reads
 * it, so it lives with the window's other preferences rather than in the
 * groups file. A group removed since leaves a dangling id, which reads as
 * "the first one" — the store resolves it, not this.
 */
export type ThemeGroup = GroupId | null;

const STORAGE_KEY = 'synapse.themeGroup';

const Saved = nullable(pipe(number(), integer(), minValue(0)));

/** Parsed, not cast (root AGENTS.md §6): anything odd means the first group. */
export function readThemeGroup(storage: Storage | undefined): ThemeGroup {
	const saved = storage?.getItem(STORAGE_KEY);
	if (!saved) return null;
	try {
		const parsed = safeParse(Saved, JSON.parse(saved));
		return parsed.success ? parsed.output : null;
	} catch {
		return null;
	}
}

/** Save it. Failure is ignored: a preference is not worth an error dialog. */
export function writeThemeGroup(
	storage: Storage | undefined,
	choice: ThemeGroup,
): void {
	try {
		storage?.setItem(STORAGE_KEY, JSON.stringify(choice));
	} catch {
		// Private browsing, a full quota — the choice lasts the session.
	}
}
