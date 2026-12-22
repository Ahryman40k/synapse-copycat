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
): Pick<Mock, 'slideshow' | 'set_slideshow'> {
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
	};
}
