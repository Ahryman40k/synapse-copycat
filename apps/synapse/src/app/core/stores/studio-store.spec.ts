import { TestBed } from '@angular/core/testing';
import {
	provideBackendApi,
	single,
	still,
	unusedCommands,
	withMock,
} from '@synapse-copycat/backend-api';
import { StudioStore } from './studio-store';

describe('StudioStore', () => {
	const setup = () => {
		TestBed.configureTestingModule({
			providers: [provideBackendApi(withMock(unusedCommands()))],
		});
		return TestBed.inject(StudioStore);
	};

	it('saves by name, and a name saved again replaces it', async () => {
		const store = setup();
		expect(await store.save(single(still('#ff0000'), 'Night desk'))).toBe(true);
		expect(await store.save(single(still('#00ff00'), 'Night desk'))).toBe(true);

		expect(store.library()).toHaveLength(1);
		expect(store.library()[0]?.layers[0]?.effects[0]?.ambience).toEqual(
			still('#00ff00'),
		);
	});

	it('says why a nameless composition was not saved', async () => {
		const store = setup();
		expect(await store.save(single(still('#ff0000'), ' '))).toBe(false);
		expect(store.problem()).toMatch(/needs a name/);
		expect(store.library()).toEqual([]);
	});

	it('removes one', async () => {
		const store = setup();
		await store.save(single(still('#ff0000'), 'A'));
		await store.remove('A');
		expect(store.library()).toEqual([]);
	});
});
