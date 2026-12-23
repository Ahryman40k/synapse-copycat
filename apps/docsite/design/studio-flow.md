# The effect studio

Rewritten 2026-12-22, from the maintainer's answers. The earlier pass limited
the studio to **colour only** — a library of named palettes — because an
ambience then had three channels and nothing could hold more. Since then an
ambience gained eight-way waves, starlight and a fourth channel, the
**reaction**, and the maintainer asked for the studio to become what the name
says: an editor of **layers**, each over **chosen LEDs**, as in Razer
Synapse's or Polychromatic's editor. Requirements: STU-1 to STU-9.

## The model

```
Composition            named, saved in the library, given to a group as a copy
└─ layers[]            bottom → top
   Layer (calque)      name · visible · blend onto what is beneath · opacity
   ├─ selection        which devices and which LEDs — per device shape
   └─ effects[]        stacked inside the layer, bottom → top
      Effect           today's Ambience: colour × motion × brightness + reaction
```

- **An effect is the ambience that already exists.** Nothing is thrown away:
  every colour source, motion, brightness and reaction — and the panel that
  edits them — is an effect, unchanged.
- **A layer is where the selection lives.** Its effects light only the LEDs
  the layer covers; outside them, the layer is transparent.
- **A group's ambience is a composition of one layer, one effect, covering
  everything.** That keeps the dashboard as it is: a card still edits its
  ambience in place. A group given a richer composition says so on its card
  ("Effect «Night desk», 3 layers") and opens it in the studio.
- **Given as a copy.** Editing the saved composition later does not change
  the groups that took it — the same rule as choosing "Rainbow" today.

### Selection, per device shape

A group mixes shapes: a 6×22 keyboard, a 1×14 mouse, a 1×1 mat, a Twinkly
strip. A selection is therefore kept **per shape**:

```
selection: {
  "6x22": { cells: [[2,3],[2,4],[3,2],[3,3],[3,4]] },   // Z Q S D on a keyboard
  "1x14": "all",
  otherwise: "none"            // or "all" — per layer
}
```

- Made on the device's own picture in the studio: click a key, drag across
  several, or take a whole row or the whole device.
- Any device of the same shape takes the same selection, so a composition
  made on one Huntsman works on another — and on any 6×22 keyboard, though a
  different board may put a different key in a cell.
- A shape the layer says nothing about is covered entirely or not at all,
  chosen per layer: a "WASD glow" layer covers nothing on the mouse; a
  "breathing base" layer covers everything everywhere.

### Composing

Per LED, layers are composed bottom to top, and inside a layer its effects
bottom to top:

```
pixel = black
for layer in layers (visible, covering this LED):
    colour = black
    for effect in layer.effects:
        colour = blend(colour, effect.at(row, column, tick, presses), effect.blend)
    pixel = mix(pixel, blend(pixel, colour, layer.blend), layer.opacity)
```

Blend modes, to start: **over** (the layer replaces what is beneath, where it
is lit), **lighter** (the brighter of the two per channel — what the reaction
uses today), **add**, **multiply** (darkens: a mask, a vignette). Pure, in
Rust (`razer/engine`) and its TypeScript twin, tested on the same cases — the
rule every channel has followed so far.

### Rhythm

Today's speeds are sliders over a range. Two additions:

- **Exact figures**: each speed shows its value and takes a typed one (a wave
  in seconds per crossing, a pulse in seconds per breath, a twinkle in
  milliseconds), with a finer step than the slider's.
- **A tempo for the composition** (beats per minute): any speed can be set
  in beats instead of seconds — "one crossing every 2 beats" — so layers keep
  time with each other, and changing the tempo moves them all together.

**As built**: the tempo is the composition's, and "in beats" is per effect —
one cycle every N beats, for everything running in it (a drifting palette, a
wave, a pulse, a twinkle). The studio writes the speeds; the engine never
hears of beats. A speed moved by hand afterwards is a choice to leave the
tempo, and the effect lets its beats go.

## The page

```
┌ Effect studio ───────────────────────────────────────────────────────────┐
│ [ Night desk ▾ ]  [ Save ]  [ Save as… ]  [ Give to «Desk» ▾ ]   ♩ 96 bpm │
├──────────────────────┬───────────────────────────────────────────────────┤
│ LAYERS               │  PREVIEW   [ Keyboard 6×22 ▾ ]                    │
│ ⠿ 👁 WASD glow  ⚙    │  ┌───────────────────────────────────────────┐   │
│ ⠿ 👁 Stars           │  │ the device, drawn key by key; the layer's │   │
│ ⠿ 👁 Base breathing  │  │ selection outlined; click / drag to select │   │
│ [ + Layer ]          │  └───────────────────────────────────────────┘   │
│                      │  [ Select ] [ Whole row ] [ All ] [ None ]       │
│ EFFECTS of WASD glow │                                                   │
│ ⠿ Solid red   ⚙      │  ┌ the chosen effect: ambience panel ─────────┐  │
│ ⠿ Reaction    ⚙      │  │ colour · motion · brightness · reaction     │  │
│ [ + Effect ]         │  └─────────────────────────────────────────────┘  │
└──────────────────────┴───────────────────────────────────────────────────┘
```

- **Layers** and **effects** reorder by drag and, without a pointer, by a
  grip that takes ↑ and ↓ — the same pattern as the show's cards.
- **The preview is the selection editor**: the shape chosen above it is
  drawn LED by LED (keys at their real place on a keyboard), the selected
  layer's cells outlined; clicking and dragging selects. Keyboard access:
  arrow keys move a cursor over the cells, Space toggles.
- The preview reacts to the browser's keys, as the ambience preview does, so
  a reaction can be tried with nothing plugged in.

## Building it — in steps

Each step is a commit of its own, usable, and working in the browser/mock
path first.

1. **The model and the engine** (STU-1, STU-9): `Composition`, `Layer`,
   `Selection`, blend modes, in Rust and TypeScript; a group holds a
   composition, an old saved group's ambience read as a one-layer one.
   Tested on both sides. No interface change.
2. **The library** (STU-6): `compositions.json`, commands to list, save,
   remove and give to a group; the mock.
3. **The studio, layers and effects** (STU-4, STU-5, STU-7): the page above
   without the selection — every layer covers everything. The group card
   names a richer composition.
4. **The selection** (STU-2, STU-3): the device drawn LED by LED, click and
   drag, keyboard cursor, per-shape storage.
5. **Rhythm** (STU-8): exact figures, then the tempo.

## Open, to decide on the way

- Whether a layer's selection could also follow **what was pressed** — a
  layer covering "the keys struck in the last second" — which would make the
  reaction a kind of selection rather than a channel.
- Whether a single device's picture should come from OpenRazer's own layout
  data, when it has one, instead of a layout written here.
