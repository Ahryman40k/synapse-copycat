import { moveItemInArray } from '@angular/cdk/drag-drop';
import { computed, inject } from '@angular/core';
import {
	patchState,
	signalStore,
	withComputed,
	withMethods,
	withState,
} from '@ngrx/signals';
import {
	type Ambience,
	BackendApi,
	type Blend,
	Composition,
	type Cover,
	type Effect,
	effectOf,
	everything,
	type Layer,
	parsedList,
	single,
	still,
} from '@synapse-copycat/backend-api';
import { cycleSeconds, inTime } from '../models/tempo';

/**
 * The studio: the composition being built, and the library it is saved to.
 *
 * **Its own store**, like the wallpapers': what is saved in the studio is not
 * application state the dashboard needs, and a group holds a copy of what it
 * was given, never a reference into this list.
 *
 * The draft lives here rather than in the page so that leaving the studio
 * for the dashboard and coming back finds the work where it was left.
 */
type StudioState = {
	library: Composition[];
	/** What the last save or removal refused with, if it did. */
	problem: string | null;
	draft: Composition;
	/** Index into `draft.layers` — bottom is 0. */
	layer: number;
	/** Index into that layer's effects — bottom is 0. */
	effect: number;
};

const clamp = (index: number, length: number) =>
	Math.max(0, Math.min(index, length - 1));

/** What a new composition starts as: one layer, one effect, everywhere. */
export const freshDraft = (): Composition => single(still('#00ff00'), '');

export const StudioStore = signalStore(
	{ providedIn: 'root' },
	withState<StudioState>({
		library: [],
		problem: null,
		draft: freshDraft(),
		layer: 0,
		effect: 0,
	}),
	withComputed((store) => ({
		currentLayer: computed<Layer | undefined>(
			() => store.draft().layers[store.layer()],
		),
		currentEffect: computed<Effect | undefined>(
			() => store.draft().layers[store.layer()]?.effects[store.effect()],
		),
		/** Whether the draft's name is one the library already holds. */
		saved: computed(() =>
			store.library().some((kept) => kept.name === store.draft().name),
		),
	})),
	withMethods((store, backendApi = inject(BackendApi)) => {
		/** Replaces the draft's layers through `change`, keeping the rest. */
		const layers = (change: (layers: Layer[]) => Layer[]) =>
			patchState(store, ({ draft }) => ({
				draft: { ...draft, layers: change([...draft.layers]) },
			}));

		/** Edits one layer, by index. */
		const editLayer = (index: number, change: (layer: Layer) => Layer) =>
			layers((all) =>
				all.map((layer, i) => (i === index ? change(layer) : layer)),
			);

		/** Edits the current layer's effects. */
		const effects = (change: (effects: Effect[]) => Effect[]) =>
			editLayer(store.layer(), (layer) => ({
				...layer,
				effects: change([...layer.effects]),
			}));

		const attempt = async (run: () => Promise<unknown>): Promise<boolean> => {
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
				await getLibrary();
			}
		};

		const getLibrary = async (): Promise<Composition[]> => {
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
		};

		return {
			getLibrary,

			/** Saves under its name, replacing one of the same name. */
			save: (composition: Composition = store.draft()) =>
				attempt(() => backendApi.invoke('save_composition', { composition })),

			remove: (name: string) =>
				attempt(() => backendApi.invoke('remove_composition', { name })),

			// ── the draft ─────────────────────────────────────────────────────

			/** Starts from a composition — one from the library, or a group's. */
			open(composition: Composition): void {
				patchState(store, {
					draft: structuredClone(composition),
					layer: clamp(
						composition.layers.length - 1,
						composition.layers.length,
					),
					effect: 0,
					problem: null,
				});
			},

			startOver(): void {
				patchState(store, { draft: freshDraft(), layer: 0, effect: 0 });
			},

			rename(name: string): void {
				patchState(store, ({ draft }) => ({ draft: { ...draft, name } }));
			},

			selectLayer(index: number): void {
				patchState(store, {
					layer: clamp(index, store.draft().layers.length),
					effect: 0,
				});
			},

			selectEffect(index: number): void {
				patchState(store, {
					effect: clamp(index, store.currentLayer()?.effects.length ?? 0),
				});
			},

			/** A new layer on top, covering everything, and selected. */
			addLayer(): void {
				const count = store.draft().layers.length;
				layers((all) => [
					...all,
					{
						name: `Layer ${count + 1}`,
						visible: true,
						blend: 'over',
						opacity: 1,
						selection: everything(),
						effects: [effectOf(still('#ffffff'))],
					},
				]);
				patchState(store, { layer: count, effect: 0 });
			},

			removeLayer(index: number): void {
				layers((all) => all.filter((_, i) => i !== index));
				patchState(store, ({ draft, layer }) => ({
					layer: clamp(layer > index ? layer - 1 : layer, draft.layers.length),
					effect: 0,
				}));
			},

			moveLayer(from: number, to: number): void {
				layers((all) => {
					moveItemInArray(all, from, to);
					return all;
				});
				patchState(store, { layer: to });
			},

			editLayer(index: number, change: Partial<Layer>): void {
				editLayer(index, (layer) => ({ ...layer, ...change }));
			},

			/**
			 * What the current layer covers on one shape of device. A mask that
			 * takes everything or nothing is stored as such — a 132-cell list of
			 * `true` says less than "all", and survives a resize worse.
			 */
			setCover(shape: string, mask: readonly boolean[], columns: number): void {
				const cover: Cover = mask.every(Boolean)
					? { kind: 'all' }
					: !mask.some(Boolean)
						? { kind: 'none' }
						: {
								kind: 'cells',
								cells: mask.flatMap((on, i) =>
									on
										? [
												[Math.floor(i / columns), i % columns] as [
													number,
													number,
												],
											]
										: [],
								),
							};
				editLayer(store.layer(), (layer) => ({
					...layer,
					selection: {
						...layer.selection,
						shapes: { ...layer.selection.shapes, [shape]: cover },
					},
				}));
			},

			/** This shape follows `otherwise` again, like any it does not name. */
			forgetShape(shape: string): void {
				editLayer(store.layer(), (layer) => {
					const rest = Object.fromEntries(
						Object.entries(layer.selection.shapes ?? {}).filter(
							([named]) => named !== shape,
						),
					);
					return { ...layer, selection: { ...layer.selection, shapes: rest } };
				});
			},

			/** On a shape the layer does not name: the whole device, or nothing. */
			setOtherwise(otherwise: boolean): void {
				editLayer(store.layer(), (layer) => ({
					...layer,
					selection: { ...layer.selection, otherwise },
				}));
			},

			/** A new effect on top of the current layer, and selected. */
			addEffect(): void {
				const count = store.currentLayer()?.effects.length ?? 0;
				effects((all) => [
					...all,
					{ ...effectOf(still('#ffffff')), blend: 'lighter' as Blend },
				]);
				patchState(store, { effect: count });
			},

			removeEffect(index: number): void {
				effects((all) => all.filter((_, i) => i !== index));
				patchState(store, ({ effect }) => ({
					effect: clamp(
						effect > index ? effect - 1 : effect,
						store.currentLayer()?.effects.length ?? 0,
					),
				}));
			},

			moveEffect(from: number, to: number): void {
				effects((all) => {
					moveItemInArray(all, from, to);
					return all;
				});
				patchState(store, { effect: to });
			},

			editEffect(index: number, change: Partial<Effect>): void {
				effects((all) =>
					all.map((effect, i) =>
						i === index ? { ...effect, ...change } : effect,
					),
				);
			},

			/**
			 * The effect's ambience, from the panel. An effect keeping time
			 * stays in time when its motion changes kind; a speed moved by hand
			 * is a choice to leave the tempo, and the beats are let go.
			 */
			setAmbience(ambience: Ambience): void {
				const tempo = store.draft().tempo;
				effects((all) =>
					all.map((effect, i) => {
						if (i !== store.effect()) return effect;
						if (!tempo || !effect.beats) return { ...effect, ambience };
						const timed = inTime(ambience, cycleSeconds(tempo, effect.beats));
						if (ambience.motion.type !== effect.ambience.motion.type) {
							return { ...effect, ambience: timed };
						}
						return JSON.stringify(timed) === JSON.stringify(ambience)
							? { ...effect, ambience }
							: { ...effect, ambience, beats: null };
					}),
				);
			},

			/**
			 * The composition's tempo, or none. Every effect keeping time is
			 * rewritten at once — that is what keeping time together means.
			 */
			setTempo(tempo: number | null): void {
				patchState(store, ({ draft }) => ({
					draft: {
						...draft,
						tempo,
						layers: tempo
							? draft.layers.map((layer) => ({
									...layer,
									effects: layer.effects.map((effect) =>
										effect.beats
											? {
													...effect,
													ambience: inTime(
														effect.ambience,
														cycleSeconds(tempo, effect.beats),
													),
												}
											: effect,
									),
								}))
							: draft.layers,
					},
				}));
			},

			/** One cycle every `beats` beats for the current effect, or free. */
			setBeats(beats: number | null): void {
				const tempo = store.draft().tempo;
				effects((all) =>
					all.map((effect, i) =>
						i !== store.effect()
							? effect
							: {
									...effect,
									beats,
									ambience:
										beats && tempo
											? inTime(effect.ambience, cycleSeconds(tempo, beats))
											: effect.ambience,
								},
					),
				);
			},
		};
	}),
);
export type StudioStore = InstanceType<typeof StudioStore>;
