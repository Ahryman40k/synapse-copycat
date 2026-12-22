import { Compositor } from '@synapse-copycat/backend-api';
import { nullable, safeParse } from 'valibot';

/**
 * Which compositor to ask for the displays: one named, or `null` to detect it
 * from the session.
 *
 * A choice exists because detection reads the session's environment, and an
 * application started from a systemd unit or a script can be missing it — or
 * run under a compositor this does not recognise by name but that speaks one
 * of the protocols it does (a sway fork, a wlroots compositor).
 */
export type CompositorChoice = Compositor | null;

const STORAGE_KEY = 'synapse.compositor';

/**
 * Read the saved choice. Parsed, not cast (root AGENTS.md §6): a name saved by
 * a later version, or edited, falls back to detection rather than throwing.
 */
export function readCompositor(storage: Storage | undefined): CompositorChoice {
	const saved = storage?.getItem(STORAGE_KEY);
	if (!saved) return null;
	try {
		const parsed = safeParse(nullable(Compositor), JSON.parse(saved));
		return parsed.success ? parsed.output : null;
	} catch {
		return null;
	}
}

/** Save it. Failure is ignored: a preference is not worth an error dialog. */
export function writeCompositor(
	storage: Storage | undefined,
	choice: CompositorChoice,
): void {
	try {
		storage?.setItem(STORAGE_KEY, JSON.stringify(choice));
	} catch {
		// Private browsing, a full quota — the choice lasts the session.
	}
}
