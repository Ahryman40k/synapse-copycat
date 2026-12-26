import { defineConfig } from 'vitepress';

// GitHub Pages serves a project site under /<repository>/, so the workflow
// passes the prefix. Locally it is the root.
const base = process.env['SITE_BASE'] ?? '/';

export default defineConfig({
	base,
	lang: 'en',
	title: 'Moodlight',
	description:
		'Light up your Linux. One ambience for your keyboard, mouse, mat and light strings.',

	cacheDir: '../../dist/.vitepress/website-cache',
	outDir: '../../dist/apps/website',
	cleanUrls: true,
	// The palette follows the ambience, not the reader's light or dark setting.
	appearance: false,

	head: [
		['link', { rel: 'icon', type: 'image/svg+xml', href: `${base}mark.svg` }],
		['meta', { name: 'theme-color', content: '#331b2e' }],
		[
			'link',
			{
				rel: 'preload',
				href: `${base}fonts/gabarito.woff2`,
				as: 'font',
				type: 'font/woff2',
				crossorigin: '',
			},
		],
	],
});
