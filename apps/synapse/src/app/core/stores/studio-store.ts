import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import {
	BackendApi,
	Composition,
	parsedList,
} from '@synapse-copycat/backend-api';

/**
 * The studio's library: the compositions saved by name.
 *
 * **Its own store**, like the wallpapers': what is saved in the studio is not
 * application state the dashboard needs, and a group holds a copy of what it
 * was given, never a reference into this list.
 */
type StudioState = {
	library: Composition[];
	/** What the last save or removal refused with, if it did. */
	problem: string | null;
};

export const StudioStore = signalStore(
	{ providedIn: 'root' },
	withState<StudioState>({ library: [], problem: null }),
	withMethods((store, backendApi = inject(BackendApi)) => ({
		async getLibrary(): Promise<Composition[]> {
			try {
				// Parsed, per item: one composition this build cannot read must
				// not cost the reader the others.
				const library = parsedList(
					Composition,
					await backendApi.invoke('compositions', {}),
					'compositions',
				);
				patchState(store, { library });
			} catch (reason) {
				console.warn('[synapse] could not read the compositions', reason);
			}
			return store.library();
		},

		/** Saves under its name, replacing one of the same name. */
		async save(composition: Composition): Promise<boolean> {
			return this.attempt(() =>
				backendApi.invoke('save_composition', { composition }),
			);
		},

		async remove(name: string): Promise<boolean> {
			return this.attempt(() =>
				backendApi.invoke('remove_composition', { name }),
			);
		},

		async attempt(run: () => Promise<unknown>): Promise<boolean> {
			try {
				await run();
				patchState(store, { problem: null });
				return true;
			} catch (thrown) {
				patchState(store, {
					problem: thrown instanceof Error ? thrown.message : String(thrown),
				});
				return false;
			} finally {
				await this.getLibrary();
			}
		},
	})),
);
export type StudioStore = InstanceType<typeof StudioStore>;
