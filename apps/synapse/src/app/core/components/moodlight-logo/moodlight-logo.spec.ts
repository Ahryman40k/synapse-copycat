import { render, screen } from '@testing-library/angular';
import { MoodlightLogo } from './moodlight-logo';

describe('MoodlightLogo', () => {
	it('is announced as one image, not its shapes', async () => {
		await render(MoodlightLogo);

		expect(screen.getByRole('img', { name: 'Moodlight' })).toBeVisible();
	});

	it('leaves every shape to the theme', async () => {
		const { container } = await render(MoodlightLogo);

		// Without these hooks the theme file would select nothing and the mark
		// would fall back to black.
		expect(container.querySelector('.moodlight-logo__light')).toBeTruthy();
		expect(container.querySelector('.moodlight-logo__gap')).toBeTruthy();
		expect(container.querySelector('[fill]')).toBeNull();
	});
});
