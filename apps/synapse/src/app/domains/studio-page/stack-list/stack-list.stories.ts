import { Component, signal } from '@angular/core';
import { type Meta, moduleMetadata, type StoryObj } from '@storybook/angular';
import { expect, userEvent, within } from 'storybook/test';
import { StackList, type StackItem, type StackMove } from './stack-list';

/**
 * A host holding the stack, so a move can be seen landing — the list only
 * says what was asked; the studio's store is what does it.
 */
@Component({
	selector: 'stack-list-story-host',
	imports: [StackList],
	template: `
		<stack-list
			noun="layer"
			[items]="items()"
			[selected]="selected()"
			(choose)="selected.set($event)"
			(move)="move($event)"
			(visibility)="toggle($event)"
		></stack-list>
	`,
})
export class StackListStoryHost {
	readonly items = signal<StackItem[]>([
		{ name: 'Base breathing', visible: true },
		{ name: 'Stars', visible: true },
		{ name: 'WASD glow', visible: false },
	]);
	readonly selected = signal(2);

	move({ from, to }: StackMove): void {
		this.items.update((items) => {
			const next = [...items];
			const [moved] = next.splice(from, 1);
			if (moved) next.splice(to, 0, moved);
			return next;
		});
		this.selected.set(to);
	}

	toggle(index: number): void {
		this.items.update((items) =>
			items.map((item, i) =>
				i === index ? { ...item, visible: !item.visible } : item,
			),
		);
	}
}

const meta: Meta<StackList> = {
	// No .mdx beside this one, so Storybook generates the docs page.
	tags: ['autodocs'],
	component: StackList,
	title: 'Synapse Application / Pages / Studio / stack list',
	decorators: [moduleMetadata({ imports: [StackListStoryHost] })],
};
export default meta;
type Story = StoryObj<StackList>;

const names = (canvasElement: HTMLElement) =>
	[...canvasElement.querySelectorAll('.stack-list__name')].map((name) =>
		name.textContent?.trim(),
	);

/** Top first: what is drawn last is read first. */
export const Layers: Story = {
	name: 'Layers, top first',
	render: () => ({ template: '<stack-list-story-host />' }),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(names(canvasElement)).toEqual([
			'WASD glow',
			'Stars',
			'Base breathing',
		]);
		await expect(
			canvas.getByRole('button', { name: 'Show WASD glow' }),
		).toHaveAttribute('aria-pressed', 'false');
	},
};

/** ⚠️ The keyboard half of the drag: the grip takes ↑ and ↓. */
export const MovedFromTheKeyboard: Story = {
	name: 'Moved from the keyboard',
	render: () => ({ template: '<stack-list-story-host />' }),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		canvas.getByRole('button', { name: /^Move Base breathing/ }).focus();
		await userEvent.keyboard('{ArrowUp}');
		await expect(names(canvasElement)).toEqual([
			'WASD glow',
			'Base breathing',
			'Stars',
		]);
	},
};
