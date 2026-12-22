import { fixedColour } from './ambience';
import type { GroupStatus } from './group';
import type { Mock } from './mock';
import { withShowFollowing, sameColours } from './mock-following';
import { mockGroups } from './mock-groups';
import { mockSlideshow } from './mock-slideshow';
import type { Slideshow } from './slideshow';

const following = () => {
	const mock = withShowFollowing({
		...mockGroups(['razer-mouse-1']),
		...mockSlideshow({ targets: [0] }),
	} as Mock);
	const call = (name: keyof Mock, args: unknown = {}) =>
		(mock[name] as (a: unknown) => unknown)(args);
	return { mock, call };
};

describe('the show and the groups it feeds', () => {
	it('stops feeding a group given other colours', async () => {
		const { call } = following();
		const [all] = (await call('groups')) as GroupStatus[];

		await call('set_group_ambience', {
			id: 0,
			ambience: { ...all.group.ambience, colour: fixedColour('#ff0000') },
		});

		expect(((await call('slideshow')) as Slideshow).targets).toEqual([]);
	});

	it('keeps feeding it when only the motion changes', async () => {
		const { call } = following();
		const [all] = (await call('groups')) as GroupStatus[];

		await call('set_group_ambience', {
			id: 0,
			ambience: {
				...all.group.ambience,
				motion: { type: 'pulse', period: 2000 },
			},
		});

		expect(((await call('slideshow')) as Slideshow).targets).toEqual([0]);
	});

	it('takes drift and repeats as layout, not as other colours', () => {
		const shown = {
			type: 'palette' as const,
			colours: ['#FF0000'],
			turnsPerSecond: 0,
			repeats: 1,
			origin: { kind: 'wallpaper' as const, path: '/a.jpg' },
		};
		expect(
			sameColours(shown, {
				...shown,
				colours: ['#ff0000'],
				turnsPerSecond: 1,
				repeats: 3,
			}),
		).toBe(true);
		expect(sameColours(shown, fixedColour('#ff0000'))).toBe(false);
	});
});
