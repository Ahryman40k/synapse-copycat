import type { Mock } from './mock';

/**
 * A folder of wallpapers, in the browser.
 *
 * There is no filesystem here and no native picker, so the folder is invented
 * and the images with it. What matters is that the *shape* is the one the
 * backend sends: a thumbnail as a `data:` URI and a palette of `#rrggbb`
 * ordered by hue.
 *
 * ⚠️ The thumbnails are generated **from the palettes**, not the other way
 * round — the real extractor reads a photograph and this cannot. That makes
 * them honest about what they are: a picture of the colours, not a picture the
 * colours came from. A page built against them looks right and proves nothing
 * about the cut, which `libs/palette` tests on its own.
 */

/** Where the browser pretends the images are. */
const FOLDER = '/home/you/Pictures/Wallpapers';

type Sample = { name: string; palette: string[] };

const SAMPLES: Sample[] = [
	{
		name: 'Harbour at dusk',
		palette: ['#1b3a5c', '#3d6b8e', '#c86a3d', '#f2c14e', '#8a4b2a'],
	},
	{
		name: 'Pine slope',
		palette: ['#16351f', '#2f5d3a', '#7a9b5c', '#c9d6a3', '#4a3b28'],
	},
	{
		name: 'Salt flat',
		palette: ['#2a2f45', '#6b7594', '#b9bed0', '#e8e4d9', '#d7a86e'],
	},
	{
		name: 'Neon alley',
		palette: ['#12111c', '#4b1f5e', '#a02b7a', '#e0457b', '#f5a25d'],
	},
];

/**
 * A gradient of the palette, as an SVG `data:` URI.
 *
 * Inline SVG rather than a base64 PNG: it is readable in the source, weighs a
 * couple of hundred bytes, and needs nothing to encode it.
 */
function thumbnail(palette: string[]): string {
	const stops = palette
		.map((colour, index) => {
			const offset = (index / Math.max(1, palette.length - 1)) * 100;
			return `<stop offset="${offset}%" stop-color="${colour}"/>`;
		})
		.join('');

	const svg =
		`<svg xmlns="http://www.w3.org/2000/svg" width="192" height="108">` +
		`<defs><linearGradient id="g" x1="0" x2="1">${stops}</linearGradient></defs>` +
		`<rect width="192" height="108" fill="url(#g)"/>` +
		`</svg>`;

	// `encodeURIComponent` rather than base64: an SVG data URI takes the source
	// as it is, and staying readable is worth the handful of extra bytes.
	return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** The path the bank would report for a sample. */
const pathOf = (name: string) =>
	`${FOLDER}/${name.toLowerCase().replaceAll(' ', '-')}.jpg`;

export function mockWallpapers(
	setters: { name: string; program: string }[] = [
		{ name: 'swww', program: 'swww' },
	],
): Pick<
	Mock,
	| 'choose_wallpaper_folder'
	| 'wallpaper_bank'
	| 'wallpaper_thumbnail'
	| 'wallpaper_palette'
	| 'wallpaper_cache'
	| 'clear_wallpaper_cache'
	| 'wallpaper_fits'
	| 'wallpaper_setters'
	| 'set_wallpaper'
> {
	return {
		// The found ones first, then a few known and absent — the shape the
		// backend answers, so the choice in the settings has both to show.
		wallpaper_setters: () => [
			...setters.map((setter) => ({ ...setter, found: true })),
			...[
				{ name: 'GNOME', program: 'gsettings' },
				{ name: 'sway', program: 'swaymsg' },
				{ name: 'feh', program: 'feh' },
			]
				.filter((known) => !setters.some((s) => s.name === known.name))
				.map((known) => ({ ...known, found: false })),
		],

		set_wallpaper: () => {
			// ⚠️ Nothing is set: there is no desktop here. It answers the way the
			// backend would so the interface can be built against the shape,
			// and refuses the way the backend would when nothing is available —
			// which is the branch worth being able to see.
			const first = setters[0];
			if (!first) throw new Error('no wallpaper setter found');
			return first.name;
		},

		choose_wallpaper_folder: () => FOLDER,

		// ⚠️ Names only, like the backend. Listing used to carry a thumbnail and
		// a palette per picture; the grid now asks per tile, and a mock that
		// answered the old shape would let the page be built against something
		// the real backend stopped sending.
		wallpaper_bank: ({ folders }) =>
			// Answers for the invented folder and nothing else, so a page that
			// asks about somewhere it was never given gets an empty answer
			// rather than the same four pictures.
			folders.includes(FOLDER)
				? SAMPLES.map((sample) => ({
						path: pathOf(sample.name),
						name: sample.name,
					}))
				: [],

		wallpaper_thumbnail: ({ path }) => {
			const sample = SAMPLES.find((entry) => pathOf(entry.name) === path);
			if (!sample) throw new Error(`no such image: ${path}`);
			return thumbnail(sample.palette);
		},

		wallpaper_palette: ({ path }) => {
			const sample = SAMPLES.find((entry) => pathOf(entry.name) === path);
			if (!sample) throw new Error(`no such image: ${path}`);
			return sample.palette;
		},

		// A cache with nothing in it: there is no disk here, and pretending to
		// a size would put a number on the page that means nothing.
		wallpaper_cache: () => ({ bytes: 0, files: 0 }),
		clear_wallpaper_cache: () => null,

		// What swww can honour. Reported rather than assumed, the same way the
		// backend does — the browser path has to show the same absences.
		wallpaper_fits: () => (setters.length ? ['fill', 'contain', 'centre'] : []),
	};
}
