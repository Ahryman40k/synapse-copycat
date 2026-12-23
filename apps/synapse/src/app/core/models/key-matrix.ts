/**
 * Where a key sits on a Razer full-size keyboard's LED matrix, by
 * `KeyboardEvent.code` — for the preview, which hears the browser's keys.
 *
 * ⚠️ **The twin of `src-tauri/src/input/keymap.rs`**, which is keyed by Linux
 * key codes and is what the hardware uses. Both are written by hand — a Razer
 * keyboard reports its matrix size, never which key is in which cell — and
 * both are tested on the same landmarks, so a cell moved on one side is a
 * failing test on the other.
 */
const ROWS: readonly (readonly [
	number,
	readonly (readonly [string, number])[],
])[] = [
	[
		0,
		[
			['Escape', 1],
			['F1', 3],
			['F2', 4],
			['F3', 5],
			['F4', 6],
			['F5', 7],
			['F6', 8],
			['F7', 9],
			['F8', 10],
			['F9', 11],
			['F10', 12],
			['F11', 13],
			['F12', 14],
			['PrintScreen', 15],
			['ScrollLock', 16],
			['Pause', 17],
		],
	],
	[
		1,
		[
			['Backquote', 1],
			['Digit1', 2],
			['Digit2', 3],
			['Digit3', 4],
			['Digit4', 5],
			['Digit5', 6],
			['Digit6', 7],
			['Digit7', 8],
			['Digit8', 9],
			['Digit9', 10],
			['Digit0', 11],
			['Minus', 12],
			['Equal', 13],
			['Backspace', 14],
			['Insert', 15],
			['Home', 16],
			['PageUp', 17],
			['NumLock', 18],
			['NumpadDivide', 19],
			['NumpadMultiply', 20],
			['NumpadSubtract', 21],
		],
	],
	[
		2,
		[
			['Tab', 1],
			['KeyQ', 2],
			['KeyW', 3],
			['KeyE', 4],
			['KeyR', 5],
			['KeyT', 6],
			['KeyY', 7],
			['KeyU', 8],
			['KeyI', 9],
			['KeyO', 10],
			['KeyP', 11],
			['BracketLeft', 12],
			['BracketRight', 13],
			['Backslash', 14],
			['Delete', 15],
			['End', 16],
			['PageDown', 17],
			['Numpad7', 18],
			['Numpad8', 19],
			['Numpad9', 20],
			['NumpadAdd', 21],
		],
	],
	[
		3,
		[
			['CapsLock', 1],
			['KeyA', 2],
			['KeyS', 3],
			['KeyD', 4],
			['KeyF', 5],
			['KeyG', 6],
			['KeyH', 7],
			['KeyJ', 8],
			['KeyK', 9],
			['KeyL', 10],
			['Semicolon', 11],
			['Quote', 12],
			['Enter', 14],
			['Numpad4', 18],
			['Numpad5', 19],
			['Numpad6', 20],
		],
	],
	[
		4,
		[
			['ShiftLeft', 1],
			['KeyZ', 3],
			['KeyX', 4],
			['KeyC', 5],
			['KeyV', 6],
			['KeyB', 7],
			['KeyN', 8],
			['KeyM', 9],
			['Comma', 10],
			['Period', 11],
			['Slash', 12],
			['ShiftRight', 14],
			['ArrowUp', 16],
			['Numpad1', 18],
			['Numpad2', 19],
			['Numpad3', 20],
			['NumpadEnter', 21],
		],
	],
	[
		5,
		[
			['ControlLeft', 1],
			['MetaLeft', 2],
			['AltLeft', 3],
			['Space', 7],
			['AltRight', 11],
			['MetaRight', 12],
			['ContextMenu', 13],
			['ControlRight', 14],
			['ArrowLeft', 15],
			['ArrowDown', 16],
			['ArrowRight', 17],
			['Numpad0', 19],
			['NumpadDecimal', 20],
		],
	],
];

const POSITIONS: ReadonlyMap<string, readonly [number, number]> = new Map(
	ROWS.flatMap(([row, keys]) =>
		keys.map(([code, column]) => [code, [row, column] as const] as const),
	),
);

/** Row and column of a key, if a full-size board has it. */
export function keyPosition(
	code: string,
): readonly [number, number] | undefined {
	return POSITIONS.get(code);
}

/** What a key is called on its cap, short enough for a cell. */
const CAPS: Readonly<Record<string, string>> = {
	Escape: 'Esc',
	Backquote: '`',
	Minus: '-',
	Equal: '=',
	Backspace: '⌫',
	Tab: 'Tab',
	BracketLeft: '[',
	BracketRight: ']',
	Backslash: '\\',
	CapsLock: 'Caps',
	Semicolon: ';',
	Quote: "'",
	Enter: 'Enter',
	ShiftLeft: 'Shift',
	ShiftRight: 'Shift',
	Comma: ',',
	Period: '.',
	Slash: '/',
	ControlLeft: 'Ctrl',
	ControlRight: 'Ctrl',
	MetaLeft: 'Super',
	MetaRight: 'Super',
	AltLeft: 'Alt',
	AltRight: 'AltGr',
	Space: 'Space',
	ContextMenu: 'Menu',
	ArrowUp: '↑',
	ArrowDown: '↓',
	ArrowLeft: '←',
	ArrowRight: '→',
	PrintScreen: 'PrtSc',
	ScrollLock: 'ScrLk',
	Pause: 'Pause',
	Insert: 'Ins',
	Delete: 'Del',
	Home: 'Home',
	End: 'End',
	PageUp: 'PgUp',
	PageDown: 'PgDn',
	NumLock: 'Num',
	NumpadDivide: '/',
	NumpadMultiply: '*',
	NumpadSubtract: '-',
	NumpadAdd: '+',
	NumpadEnter: 'Enter',
	NumpadDecimal: '.',
};

/** A key's name, from its `KeyboardEvent.code`: `KeyW` is W, `Digit1` is 1. */
export function keyName(code: string): string {
	return (
		CAPS[code] ??
		code
			.replace(/^Key/, '')
			.replace(/^Digit/, '')
			.replace(/^Numpad/, 'Num ')
	);
}

/**
 * The name of the key in every cell of a full-size board's matrix, flat and
 * row by row — `undefined` where no key sits. For a grid of `rows × columns`.
 */
export function keyLabels(
	rows: number,
	columns: number,
): (string | undefined)[] {
	const labels: (string | undefined)[] = Array(rows * columns).fill(undefined);
	for (const [code, [row, column]] of POSITIONS) {
		if (row < rows && column < columns) {
			labels[row * columns + column] = keyName(code);
		}
	}
	return labels;
}
