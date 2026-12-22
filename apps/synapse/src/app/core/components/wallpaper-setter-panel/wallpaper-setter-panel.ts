import {
	ChangeDetectionStrategy,
	Component,
	computed,
	input,
	linkedSignal,
	output,
} from '@angular/core';
import type {
	SetterChoice,
	WallpaperSetter,
} from '@synapse-copycat/backend-api';
import {
	Panel,
	Select,
	type SelectOption,
	TextField,
} from '@synapse-copycat/ui';

/** What the select carries for the two choices that are not a setter. */
const AUTO = 'auto';
const COMMAND = 'command';

/**
 * How the desktop wallpaper is set — found, named, or the reader's own
 * command.
 *
 * There is no common way to set a wallpaper on Linux: whatever draws the
 * desktop decides, and Wayland has no protocol for asking it. The adapters
 * cover the usual ones; this is where the reader corrects the guess, or
 * covers what no adapter knows with a command of their own.
 *
 * Presentational: the page hands it the list and the choice and saves what
 * it emits.
 */
@Component({
	selector: 'wallpaper-setter-panel',
	templateUrl: './wallpaper-setter-panel.html',
	styleUrl: './wallpaper-setter-panel.scss',
	imports: [Panel, Select, TextField],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WallpaperSetterPanel {
	/** Every setter known, found ones first — as `wallpaper_setters` answers. */
	readonly setters = input<readonly WallpaperSetter[]>([]);

	readonly choice = input<SetterChoice>({ kind: 'auto' });

	readonly choiceChange = output<SetterChoice>();

	protected readonly found = computed(() =>
		this.setters().filter((setter) => setter.found),
	);

	protected readonly options = computed<readonly SelectOption[]>(() => {
		const first = this.found()[0];
		return [
			{
				value: AUTO,
				label: first
					? `Find it — ${first.name} here`
					: 'Find it — nothing found here',
			},
			...this.setters().map((setter) => ({
				value: setter.name,
				label: setter.found ? setter.name : `${setter.name} (not found here)`,
			})),
			{ value: COMMAND, label: 'My own command…' },
		];
	});

	/**
	 * What the select shows. Its own signal, reset by the input: choosing
	 * "my own command" shows the field before there is a command to save.
	 */
	protected readonly selected = linkedSignal(() => {
		const choice = this.choice();
		return choice.kind === 'named'
			? choice.name
			: choice.kind === 'command'
				? COMMAND
				: AUTO;
	});

	/** The command as saved, for the field to start from. */
	protected readonly command = computed(() => {
		const choice = this.choice();
		return choice.kind === 'command' ? choice.command : '';
	});

	/** What the choice comes to, in words. */
	protected readonly summary = computed(() => {
		const choice = this.choice();
		switch (choice.kind) {
			case 'auto': {
				const first = this.found()[0];
				return first
					? `${first.name} sets it — the first found here.`
					: 'Nothing found here can set it. Name a tool, or give a command of your own.';
			}
			case 'named': {
				const named = this.setters().find((s) => s.name === choice.name);
				return named && !named.found
					? `${choice.name} is not found here — its desktop, shell or daemon is not running, or ${named.program} is not installed.`
					: `${choice.name} sets it.`;
			}
			case 'command':
				return choice.command.trim()
					? 'Your command sets it.'
					: 'Give the command below.';
		}
	});

	/** Whether the summary is a warning rather than a statement. */
	protected readonly unsure = computed(() => {
		const choice = this.choice();
		if (choice.kind === 'auto') return this.found().length === 0;
		if (choice.kind === 'command') return !choice.command.trim();
		return !this.setters().find((s) => s.name === choice.name)?.found;
	});

	protected onSelect(value: string | undefined): void {
		if (!value) return;
		this.selected.set(value);
		if (value === AUTO) {
			this.choiceChange.emit({ kind: 'auto' });
		} else if (value === COMMAND) {
			// Nothing saved yet: the field below asks for it. A command that
			// was there before is kept.
			if (this.command()) {
				this.choiceChange.emit({ kind: 'command', command: this.command() });
			}
		} else {
			this.choiceChange.emit({ kind: 'named', name: value });
		}
	}

	protected onCommand(command: string): void {
		const trimmed = command.trim();
		if (trimmed) this.choiceChange.emit({ kind: 'command', command: trimmed });
	}
}
