import type { Mock } from './mock';
import { emptySlideshow, type Slideshow } from './slideshow';

/**
 * A slideshow the browser path can actually arrange.
 *
 * ⚠️ **Stateful, for the same reason `mockGroups` is.** A table of constants
 * can express "here is a show"; it cannot express "add three pictures to the
 * playlist, reorder them, and read back what you arranged". The page's whole
 * job is arranging, so a fixed answer would let it be built against something
 * that never changes and looks finished until Tauri.
 *
 * Nothing rotates here. There is no desktop, no timer worth running, and no
 * battery — the browser path proves the arrangement, and the rotation is the
 * backend's to prove against the fake daemon.
 */
export function mockSlideshow(
	start: Partial<Slideshow> = {},
): Pick<Mock, 'slideshow' | 'set_slideshow' | 'step_slideshow'> {
	let held: Slideshow = { ...emptySlideshow(), ...start };

	return {
		slideshow: () => held,
		// Where the show is stays the mock's, as it stays the backend's: the
		// window's copy of `playing` can be older than the rotation.
		set_slideshow: ({ show }) => {
			held = {
				...show,
				playing: held.playing,
				lastWallpaper: held.lastWallpaper,
			};
			return null;
		},
		// The transport moves where the show is — the one rotation the browser
		// has. The desktop is not touched: there is none.
		step_slideshow: ({ step }) => {
			const list = held.playlist;
			if (list.length === 0) return held;
			if (typeof step === 'object') {
				// Only a picture of the show, as the backend refuses one taken
				// out meanwhile.
				if (list.includes(step.to)) held = { ...held, playing: step.to };
				return held;
			}
			const now = held.playing ? list.indexOf(held.playing) : -1;
			const index = {
				first: 0,
				last: list.length - 1,
				previous:
					now < 0 ? list.length - 1 : (now + list.length - 1) % list.length,
				// Shuffle is the backend's dice; here, next is the next in the list.
				next: (now + 1) % list.length,
			}[step];
			held = { ...held, playing: list[index] };
			return held;
		},
	};
}
