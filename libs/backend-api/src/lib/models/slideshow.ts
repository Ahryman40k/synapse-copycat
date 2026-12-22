import {
	array,
	boolean,
	type InferOutput,
	integer,
	literal,
	maxValue,
	minValue,
	nullable,
	number,
	object,
	optional,
	picklist,
	pipe,
	string,
	union,
	variant,
} from 'valibot';
import { GroupId } from './group';

/**
 * A slideshow: a bank of images, a playlist drawn from it, and a timer.
 *
 * The mirror of `slideshow::state` on the Rust side. Root AGENTS.md §6 is why
 * it is a schema and not only a type — it crosses the IPC boundary, so the
 * static type is a lie until something has parsed it.
 *
 * ⚠️ **The bank and the playlist are different things**, and conflating them is
 * the mistake this shape exists to prevent. The bank is every image in the
 * chosen folders, derived from disk and never edited. The playlist is the
 * ordered handful that plays — twenty photographs in the folder, five in the
 * show.
 */

/** How an image is made to cover a screen it does not match. */
export const Fit = picklist(['fill', 'contain', 'stretch', 'centre', 'tile']);
export type Fit = InferOutput<typeof Fit>;

/** In words, for a control. */
export const FIT_LABELS: Record<Fit, string> = {
	fill: 'Fill the screen',
	contain: 'Fit inside',
	stretch: 'Stretch',
	centre: 'Centre',
	tile: 'Tile',
};

/**
 * A press of the show's transport, or a click on a picture of the playlist.
 * First, previous and last go by the list; next is the rotation's own next —
 * the timer, early; `{ to }` is that picture, by path, so a list rearranged in
 * between cannot turn the click into another picture.
 */
export const SlideshowStep = union([
	picklist(['first', 'previous', 'next', 'last']),
	object({ to: string() }),
]);
export type SlideshowStep = InferOutput<typeof SlideshowStep>;

export const Order = picklist(['listed', 'shuffle']);
export type Order = InferOutput<typeof Order>;

/**
 * What to stop when the machine is on its own power.
 *
 * Two thresholds, because they buy very different amounts. Holding the rotation
 * saves one image decode every several minutes, which is almost nothing;
 * stopping the engine saves thirty frames a second across every device, which
 * is the whole cost. The first is a courtesy, the second is the economy.
 */
export interface OnBattery {
	pauseRotation: boolean;
	/**
	 * Stop every group below this charge — which turns the devices off, since a
	 * stopped group darkens its members. `null` never stops them.
	 */
	stopEngineBelow: number | null;
}

/** Below a minute is a strobe; above a day it has stopped being a slideshow. */
export const EVERY_MINUTES = { least: 1, most: 1440 } as const;

/**
 * ⚠️ **Written out, and the schema annotated against it** rather than inferred
 * with `InferOutput`.
 *
 * Not a style choice. Inferred, this type reaches `BackendCommands`, which
 * `Mock` maps over key by key — and the cost is not linear in the number of
 * fields. One field typechecked; two exhausted a four-gigabyte heap. Spelling
 * the shape costs a dozen lines and makes the wire contract readable, which for
 * a wire contract is worth having anyway.
 */
export interface Slideshow {
	/** Nothing rotates until this is on, and turning it off keeps the order. */
	enabled: boolean;
	/**
	 * The bank's sources. Every image found in them is available to the
	 * playlist — the folders are the state, their contents never are.
	 */
	directories: string[];
	/**
	 * The playlist, in order. Paths rather than indices, so rearranging a folder
	 * cannot silently reorder the show. A path no longer in the bank stays and
	 * is shown as missing rather than dropped: an unplugged drive is not the
	 * same event as a picture taken out of the list.
	 */
	playlist: string[];
	everyMinutes: number;
	order: Order;
	fit: Fit;
	/**
	 * The groups this show feeds — and nothing else. The relationship lives on
	 * the show, never on a group's ambience, so no rotation touches a group the
	 * user did not point it at.
	 */
	targets: number[];
	onBattery: OnBattery;
	/** Where the show is, carried so a restart resumes rather than reopening. */
	playing: string | null;
	/** How the wallpaper is set: found, named, or the reader's own command. */
	setter: SetterChoice;
	/**
	 * What the last rotation's wallpaper came to — the backend's to write. A
	 * desktop that never changes must not look like a show that is not
	 * running.
	 */
	lastWallpaper: WallpaperOutcome | null;
}

/**
 * How the wallpaper is set — `wallpaper::Choice`.
 *
 * The adapters will never cover every shell and daemon, so the last word is
 * the reader's own command, `{path}` where the picture goes and `{fit}` for
 * the fit. Run without a shell; the path is always one whole word.
 */
export type SetterChoice =
	| { kind: 'auto' }
	| { kind: 'named'; name: string }
	| { kind: 'command'; command: string };

export interface WallpaperOutcome {
	setter: string | null;
	problem: string | null;
}

export const SetterChoiceSchema = variant('kind', [
	object({ kind: literal('auto') }),
	object({ kind: literal('named'), name: string() }),
	object({ kind: literal('command'), command: string() }),
]);

export const WallpaperOutcomeSchema = object({
	setter: nullable(string()),
	problem: nullable(string()),
});

export const OnBatterySchema = object({
	pauseRotation: boolean(),
	stopEngineBelow: nullable(
		pipe(number(), integer(), minValue(1), maxValue(100)),
	),
});

export const SlideshowSchema = object({
	enabled: boolean(),
	directories: array(string()),
	playlist: array(string()),
	everyMinutes: pipe(
		number(),
		integer(),
		minValue(EVERY_MINUTES.least),
		maxValue(EVERY_MINUTES.most),
	),
	order: Order,
	fit: Fit,
	targets: array(GroupId),
	onBattery: OnBatterySchema,
	playing: nullable(string()),
	// Optional on read: a backend older than the setting answers without it.
	setter: optional(SetterChoiceSchema, { kind: 'auto' }),
	lastWallpaper: optional(nullable(WallpaperOutcomeSchema), null),
});

/** An image in the bank, before anything has been decoded. */
export const Listed = object({ path: string(), name: string() });
export type Listed = InferOutput<typeof Listed>;

/** What the thumbnail cache is holding. */
export const CacheSize = object({
	bytes: pipe(number(), minValue(0)),
	files: pipe(number(), integer(), minValue(0)),
});
export type CacheSize = InferOutput<typeof CacheSize>;

/** A show with nothing arranged yet — what a first run starts from. */
export const emptySlideshow = (): Slideshow => ({
	enabled: false,
	directories: [],
	playlist: [],
	everyMinutes: 10,
	order: 'listed',
	fit: 'fill',
	targets: [],
	onBattery: { pauseRotation: true, stopEngineBelow: 20 },
	playing: null,
	setter: { kind: 'auto' },
	lastWallpaper: null,
});

/**
 * A playlist entry, and whether the picture behind it is still there.
 *
 * ⚠️ Missing is a state, not a removal. A picture on an unplugged drive comes
 * back; one the user took out of the list does not. Dropping the first silently
 * would lose an arrangement they never changed.
 */
export const Entry = variant('state', [
	object({ state: literal('present'), path: string(), name: string() }),
	object({ state: literal('missing'), path: string() }),
]);
export type Entry = InferOutput<typeof Entry>;

/** The playlist against the bank, saying which entries are still there. */
export function entriesOf(playlist: string[], bank: Listed[]): Entry[] {
	const known = new Map(bank.map((listed) => [listed.path, listed.name]));
	return playlist.map((path) => {
		const name = known.get(path);
		return name === undefined
			? ({ state: 'missing', path } as const)
			: ({ state: 'present', path, name } as const);
	});
}

/** Everything in the bank the playlist has not taken. */
export function unplayed(playlist: string[], bank: Listed[]): Listed[] {
	const chosen = new Set(playlist);
	return bank.filter((listed) => !chosen.has(listed.path));
}
