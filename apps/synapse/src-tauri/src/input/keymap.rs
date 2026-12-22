//! Where a key sits on a Razer full-size keyboard's LED matrix.
//!
//! ⚠️ **Written here, not read from the device** — a Razer keyboard reports its
//! matrix size, never which key sits in which cell. This is the layout of the
//! full-size ANSI boards (the Huntsman Elite, the BlackWidows): Escape in
//! column 1, the function row on row 0, the main block below, the navigation
//! cluster from column 15 and the keypad from column 18. Column 0 is the macro
//! column on boards that have one. Rows past 5 — the Huntsman Elite's wrist
//! rest — hold no keys.
//!
//! **To be checked key by key on the hardware**: a cell one off lights the
//! neighbour, which a reader sees at once and a test cannot.
//!
//! Keyed by the Linux key codes of `input-event-codes.h`. Its twin for the
//! browser preview, keyed by `KeyboardEvent.code`, is in
//! `apps/synapse/src/app/core/models/key-matrix.ts`; both are tested on the
//! same keys.

/// Row and column of a Linux key code, if this board has that key.
pub fn position(code: u16) -> Option<(u8, u8)> {
    let at = match code {
        // ── row 0: Escape, F1–F12, the three above the navigation cluster
        1 => (0, 1),                           // Esc
        59..=68 => (0, (code - 59 + 3) as u8), // F1–F10 → 3..12
        87 => (0, 13),                         // F11
        88 => (0, 14),                         // F12
        99 => (0, 15),                         // Print Screen
        70 => (0, 16),                         // Scroll Lock
        119 => (0, 17),                        // Pause

        // ── row 1: ` 1–0 - = Backspace, Insert Home PgUp, the keypad's top
        41 => (1, 1),                        // `
        2..=11 => (1, (code - 2 + 2) as u8), // 1–0 → 2..11
        12 => (1, 12),                       // -
        13 => (1, 13),                       // =
        14 => (1, 14),                       // Backspace
        110 => (1, 15),                      // Insert
        102 => (1, 16),                      // Home
        104 => (1, 17),                      // Page Up
        69 => (1, 18),                       // Num Lock
        98 => (1, 19),                       // keypad /
        55 => (1, 20),                       // keypad *
        74 => (1, 21),                       // keypad -

        // ── row 2: Tab Q–P [ ] \, Delete End PgDn, keypad 7 8 9 +
        15 => (2, 1),                          // Tab
        16..=25 => (2, (code - 16 + 2) as u8), // Q–P → 2..11
        26 => (2, 12),                         // [
        27 => (2, 13),                         // ]
        43 => (2, 14),                         // \
        111 => (2, 15),                        // Delete
        107 => (2, 16),                        // End
        109 => (2, 17),                        // Page Down
        71 => (2, 18),                         // keypad 7
        72 => (2, 19),                         // keypad 8
        73 => (2, 20),                         // keypad 9
        78 => (2, 21),                         // keypad +

        // ── row 3: Caps A–L ; ' Enter, keypad 4 5 6
        58 => (3, 1),                          // Caps Lock
        30..=38 => (3, (code - 30 + 2) as u8), // A–L → 2..10
        39 => (3, 11),                         // ;
        40 => (3, 12),                         // '
        28 => (3, 14),                         // Enter
        75 => (3, 18),                         // keypad 4
        76 => (3, 19),                         // keypad 5
        77 => (3, 20),                         // keypad 6

        // ── row 4: Shift Z–M , . / Shift, Up, keypad 1 2 3 Enter
        42 => (4, 1),                          // left Shift
        44..=50 => (4, (code - 44 + 3) as u8), // Z–M → 3..9
        51 => (4, 10),                         // ,
        52 => (4, 11),                         // .
        53 => (4, 12),                         // /
        54 => (4, 14),                         // right Shift
        103 => (4, 16),                        // Up
        79 => (4, 18),                         // keypad 1
        80 => (4, 19),                         // keypad 2
        81 => (4, 20),                         // keypad 3
        96 => (4, 21),                         // keypad Enter

        // ── row 5: Ctrl Super Alt Space Alt Fn Menu Ctrl, arrows, keypad 0 .
        29 => (5, 1),   // left Ctrl
        125 => (5, 2),  // left Super
        56 => (5, 3),   // left Alt
        57 => (5, 7),   // Space
        100 => (5, 11), // right Alt
        126 => (5, 12), // right Super, where Fn sits on boards that send it
        127 => (5, 13), // Menu
        97 => (5, 14),  // right Ctrl
        105 => (5, 15), // Left
        108 => (5, 16), // Down
        106 => (5, 17), // Right
        82 => (5, 19),  // keypad 0
        83 => (5, 20),  // keypad .

        _ => return None,
    };
    Some(at)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The same keys and cells are asserted in `key-matrix.spec.ts`.
    #[test]
    fn the_landmarks_sit_where_the_browser_puts_them() {
        assert_eq!(position(1), Some((0, 1)), "Escape");
        assert_eq!(position(59), Some((0, 3)), "F1");
        assert_eq!(position(88), Some((0, 14)), "F12");
        assert_eq!(position(2), Some((1, 2)), "1");
        assert_eq!(position(16), Some((2, 2)), "Q");
        assert_eq!(position(30), Some((3, 2)), "A");
        assert_eq!(position(44), Some((4, 3)), "Z");
        assert_eq!(position(57), Some((5, 7)), "Space");
        assert_eq!(position(103), Some((4, 16)), "Up");
        assert_eq!(position(96), Some((4, 21)), "keypad Enter");
    }

    #[test]
    fn a_key_the_board_lacks_has_no_place() {
        assert_eq!(position(0), None);
        assert_eq!(position(0x110), None, "a mouse button is not a key");
    }
}
