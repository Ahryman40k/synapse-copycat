import type { Fit } from '@synapse-copycat/backend-api';

/**
 * How a picture is drawn in a screen-shaped preview, so the preview says what
 * the desktop will show.
 *
 * The preview box always has the screen's ratio — every card the same size —
 * and the picture is drawn whole inside it. When the fit crops, `frame` is the
 * part of the picture that will be on screen, as fractions of the box, centred;
 * everything outside it is what the desktop loses, dimmed rather than hidden,
 * so the cut is seen before it is made.
 */
export type Framing = {
	/** How the `<img>` fills the box. */
	objectFit: 'contain' | 'fill';
	/** The visible part when the fit crops; absent when nothing is lost. */
	frame?: { width: number; height: number };
};

/** Ratios closer than this are the same shape: no frame for a rounding error. */
const SAME_SHAPE = 0.01;

/**
 * @param imageRatio the picture's width over height, once known
 * @param screenRatio the screen's width over height
 *
 * ⚠️ `centre` and `tile` depend on the picture's size in pixels against the
 * screen's, which a thumbnail does not carry — the picture is shown whole for
 * them, an approximation rather than a guess dressed as a preview.
 */
export function framing(
	fit: Fit,
	imageRatio: number | undefined,
	screenRatio: number,
): Framing {
	if (fit === 'stretch') return { objectFit: 'fill' };
	if (fit !== 'fill' || !imageRatio) return { objectFit: 'contain' };
	if (Math.abs(imageRatio - screenRatio) / screenRatio < SAME_SHAPE) {
		return { objectFit: 'contain' };
	}

	// Drawn whole ("contain"), the picture spans the box along one side. The
	// screen then shows a screen-shaped window of it, as large as fits: the
	// full height of a wider picture, the full width of a taller one.
	return imageRatio > screenRatio
		? // Wider: full width of the box, shorter than it; the sides are lost.
			{
				objectFit: 'contain',
				frame: {
					width: screenRatio / imageRatio,
					height: screenRatio / imageRatio,
				},
			}
		: // Taller: full height of the box, narrower than it; top and bottom lost.
			{
				objectFit: 'contain',
				frame: {
					width: imageRatio / screenRatio,
					height: imageRatio / screenRatio,
				},
			};
}
