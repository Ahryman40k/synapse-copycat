# Synapse — requirements register

> Derived from the code at commit `6f08ba2`, kept up to date with every
> visible change since (see the working agreement in `AGENTS.md` §14), and from the maintainer's
> [feature inventory](../apps/docsite/product/features.md), which is the
> authoritative per-mode status record (browser/mock · Tauri+fake · real
> hardware) with source references and tickets. This register is the
> complement, not a copy: one numbered, stable ID per requirement, for
> traceability in issues, reviews and QA reports. When the two disagree,
> the inventory wins and this file has a bug.
>
> States: **✅ met** (wired end to end, automated coverage) · **⚠️ partial**
> (wired with a named caveat — most often "unverified on real hardware") ·
> **❌ open** (visible intent, nothing behind it yet).

## 1. Product definition

A Tauri application that runs on Linux and manages light ambience in a room
across Razer Chroma and Twinkly devices — with a QA record confirming it
works. Guiding principle throughout: **the interface never lies** — what is
shown is what the hardware does, and what is missing says so.

## 2. Discovery and inventory

| ID     | Requirement                                                                                                                                                                                                                          | State                                                                                                        |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| DEC-1  | Enumerate Razer devices through the OpenRazer daemon (D-Bus, session bus)                                                                                                                                                            | ✅                                                                                                           |
| DEC-2  | Discover Twinkly strips by sweeping the subnet (UDP 5555 + HTTP `gestalt`)                                                                                                                                                           | ⚠️ unverified on a real strip                                                                                |
| DEC-3  | Identify every participant by a stable name — a Razer serial, or `twinkly-<mac>` (survives a DHCP lease change)                                                                                                                      | ✅                                                                                                           |
| DEC-4  | Let the user switch each discovery source on/off (Chroma, Twinkly, Govee); off means **no traffic**, and the preference persists                                                                                                     | ✅                                                                                                           |
| DEC-5  | Follow Razer plug/unplug live (D-Bus hotplug signals → one event carrying the fresh list, bursts settled over 300 ms)                                                                                                                | ⚠️ unverified on hardware                                                                                    |
| DEC-6  | Follow Twinkly arrival/departure by periodic re-sweep (15 s), only while the source switch allows it, emitting only on a real change; an interface that re-subscribes (a reload) is sent the current list at once                    | ⚠️ unverified on hardware                                                                                    |
| DEC-7  | One failing device never blanks the dashboard — it is skipped and logged                                                                                                                                                             | ✅                                                                                                           |
| DEC-8  | Discover each device's actual capabilities (D-Bus introspection), so controls can exist only where the hardware answers                                                                                                              | ✅ (`capabilities` command)                                                                                  |
| DEC-9  | Govee / Hue / Nanoleaf sources — landscape and candidates in the docsite's [lighting landscape](../apps/docsite/technical/lighting-landscape.md)                                                                                     | ❌ deferred — switch shown disabled, honest                                                                  |
| DEC-10 | A device that changes product id with its link (wireless receiver vs cable) keeps one picture — an alias table maps the ids to the one pictured                                                                                      | ✅ (Basilisk Ultimate only so far)                                                                           |
| DEC-11 | Report what the machine has, on the settings page: desktop and session kind (Wayland/X11), the OpenRazer daemon (version and device count, or why it is unavailable), the Twinkly support and the strips found                       | ✅                                                                                                           |
| DEC-12 | Track each participant's presence over time (present / unreadable / absent, since when) in the backend, and show an absent one dimmed in its group rather than as if it were driven                                                  | ❌ designed, not built                                                                                       |
| DEC-13 | List the displays on the settings page — each with its connector, model, resolution, refresh and scale, and its state, a connected one that is switched off included. Asked of the compositor: the toolkit only sees enabled outputs | ✅ niri run on the bench; Hyprland, sway, KDE and X11 parsed from documented output, not run; GNOME not done |
| DEC-14 | The compositor to ask for the displays is detected from the session, or chosen in the settings (saved); the page says which, and why there is no list when there is none                                                             | ✅                                                                                                           |

## 3. Groups and ambiences

| ID     | Requirement                                                                                                                                                                                    | State                                                                                               |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| GRP-1  | Create, rename, remove groups of participants (removal confirmed on the card)                                                                                                                  | ✅                                                                                                  |
| GRP-2  | A participant belongs to at most one group; a refusal names the holding group so the interface can offer the move                                                                              | ✅                                                                                                  |
| GRP-3  | Move a participant between groups by drag **and** without a pointer                                                                                                                            | ✅                                                                                                  |
| GRP-4  | Persist every group change to disk before answering; a restart restores the exact state                                                                                                        | ✅ (first run: ticket `0012`)                                                                       |
| GRP-5  | First run: everything found forms one group, already drawing                                                                                                                                   | ✅                                                                                                  |
| GRP-6  | An ambience is three composable channels — colour (fixed / rainbow / **palette from an image**), motion (still / wave in eight directions / pulse / starlight), brightness (fixed / circadian) | ✅                                                                                                  |
| GRP-7  | Preview any ambience live in the interface, with zero devices and no daemon                                                                                                                    | ✅                                                                                                  |
| GRP-8  | Per-group cadence (10/30/60 Hz) — a request, not a promise: the achieved figure is shown                                                                                                       | ✅                                                                                                  |
| GRP-9  | Changing a running group's ambience takes effect without a restart                                                                                                                             | ✅                                                                                                  |
| GRP-10 | A group starts and runs **without the OpenRazer daemon** — only its Razer participants are skipped                                                                                             | ✅ (real daemon-less machine untested)                                                              |
| GRP-11 | A strip that joins the network after its group started is adopted at the next sweep                                                                                                            | ⚠️ blinks running members — documented                                                              |
| GRP-12 | Circadian brightness follows the **local** hour                                                                                                                                                | ⚠️ UTC today, stated in the code                                                                    |
| GRP-13 | A wave travels in any of eight directions — left, right, up, down and the four diagonals — across every shape at once (a one-row strip takes the horizontal part)                              | ✅                                                                                                  |
| GRP-14 | Starlight: random LEDs light up and fade, at a chosen density and length — random yet a pure function of the instant (a hash of where and when), so the preview draws the device's sky         | ✅                                                                                                  |
| GRP-15 | Reactive: a key struck lights up and fades, optionally spreading to the keys around it (a ripple) or setting off a second effect                                                               | ❌ asked 2026-12-22 — needs the keyboard's key presses, which OpenRazer does not report to a client |

## 4. Rendering engine

| ID    | Requirement                                                                                                                             | State                         |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| ENG-1 | One task per device; the interval covers the slowest device, never the sum                                                              | ✅                            |
| ENG-2 | Matrix devices: send only the rows that changed (one D-Bus round trip **per row**, ~700 µs measured)                                    | ✅                            |
| ENG-3 | No matrix: the frame's average colour as a static effect, only when it changes — shown as "one colour", not as a failure                | ✅                            |
| ENG-4 | Twinkly: stretch the composed image across all LEDs and stream it in real time (UDP 7777, v3 datagrams, 900-byte fragments, RGBW aware) | ⚠️ unverified on a real strip |
| ENG-5 | Every device paces itself: a slow one skips ticks without slowing the group, and the achieved rate is reported                          | ✅                            |
| ENG-6 | An unreachable participant is skipped with its reason, visible on the group card                                                        | ✅                            |
| ENG-7 | 30 consecutive failed frames stop that device's runner (unplugged mid-ambience)                                                         | ✅                            |
| ENG-8 | On stop, a Razer device keeps its last frame; a Twinkly pins the last frame's average as its static colour                              | ⚠️ unverified on a real strip |

## 5. Per-device control

| ID    | Requirement                                                                                                                             | State                                                |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| DEV-1 | Every device opens from its tile into a dialog carrying its page by kind (pages fetched on open, not at startup)                        | ✅                                                   |
| DEV-2 | The dialog states what the engine is doing with the device (group, picture/average, achieved Hz, skip reason)                           | ✅                                                   |
| DEV-3 | Twinkly page: switch it lit/dark and pick its static colour; the shown state is **read back from the device** and validated (`#rrggbb`) | ⚠️ unverified on a real strip                        |
| DEV-4 | Writes to a strip are latest-wins: a colour drag never queues stale values                                                              | ✅ (against the mock)                                |
| DEV-5 | Authenticated Twinkly session: challenge login, 4-hour token, exactly one re-login on 401                                               | ⚠️ unverified on a real strip                        |
| DEV-6 | Razer pages (DPI, polling rate, brightness, effects, bindings…) reach the hardware                                                      | ❌ interface only — ticketed (`0007`–`0010`, `0017`) |
| DEV-7 | "Apply to all" held separately for effect and for brightness                                                                            | ✅ (interface state)                                 |
| DEV-8 | The open section of each device page is remembered per device                                                                           | ✅                                                   |

## 6. Wallpapers and slideshow

| ID     | Requirement                                                                                                                                                                                                                                                                                                                                       | State                                                                                      |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| WAL-1  | Pick a wallpaper folder once (native dialog); remembered between runs                                                                                                                                                                                                                                                                             | ✅                                                                                         |
| WAL-2  | List the folder with a thumbnail and a 5-colour palette per image — deterministic OKLab splitting, never a raw path across the IPC                                                                                                                                                                                                                | ✅                                                                                         |
| WAL-2a | The palette is picked in one of three styles behind one factory — faithful (each cluster's mean), chromatic (greys left out), **vivid** (hues pushed to the sRGB edge at an LED-friendly lightness, the default) — and a picture with no colour stays grey                                                                                        | ✅ (`palette` crate, `compare` example to judge them)                                      |
| WAL-3  | Apply an image's palette to a group's ambience (held still — the mapping to the picture is the point)                                                                                                                                                                                                                                             | ✅                                                                                         |
| WAL-4  | Detect which wallpaper setter this machine has — DankMaterialShell (a shell drawing over everything, first when it runs), GNOME, Cinnamon, MATE, KDE, XFCE, LXQt, sway, awww/swww, hyprpaper, feh — a daemon's client only when its daemon runs; say so, an empty list is an honest answer                                                        | ⚠️ setter execution untested on live desktops                                              |
| WAL-5  | Actually set the desktop wallpaper, reporting which setter did it — a separate gesture from applying the palette to the lighting                                                                                                                                                                                                                  | ⚠️ untested on live desktops                                                               |
| WAL-6  | Slideshow: arrange a playlist from the bank and rotate on a timer **with the window closed**                                                                                                                                                                                                                                                      | ✅                                                                                         |
| WAL-7  | On battery, the slideshow holds the current image                                                                                                                                                                                                                                                                                                 | ✅ (unit-tested without a battery)                                                         |
| WAL-8  | The arrangement persists in its own file, rewritten on every change                                                                                                                                                                                                                                                                               | ✅                                                                                         |
| WAL-9  | The bank shows only what the show has not taken, a page at a time (20 / 50 / 100 per page)                                                                                                                                                                                                                                                        | ✅                                                                                         |
| WAL-10 | The show is a horizontal row of equal cards in play order — each with its rank beside its name, its picture, its palette, a grip to reorder and a close; the panel below follows the head of the show                                                                                                                                             | ✅                                                                                         |
| WAL-11 | The show's playlist is a self-contained component, with no frame of its own, so it can be shown outside the backgrounds page (e.g. floating)                                                                                                                                                                                                      | ✅ (only placed on the backgrounds page so far)                                            |
| WAL-12 | The page's configuration (when it plays, on battery, thumbnails kept, what this machine has) sits behind its own Options button, two columns wide                                                                                                                                                                                                 | ✅                                                                                         |
| WAL-13 | A show card previews the picture at the **screen's ratio**, as the Fit setting will draw it: when it crops, the kept part is framed and the lost part dimmed, not hidden                                                                                                                                                                          | ✅ (centre and tile shown whole — a thumbnail does not carry the picture's size)           |
| WAL-14 | Reordering the show works without a pointer: the grip is a button that takes ← and →                                                                                                                                                                                                                                                              | ✅                                                                                         |
| WAL-15 | The show marks the picture on the desktop — the one whose colours its groups are playing: "Now showing" while it runs, "Last shown" when switched off. The backend announces every rotation (`slideshow_changed`), and saving the arrangement never moves the show's position                                                                     | ✅ browser and unit tests; ⚠️ not yet watched rotating under Tauri                         |
| WAL-16 | The show's palettes are kept on disk (`~/.cache/synapse/palettes.json`) — only the playlist's pictures, one palette per style and size so another generator never recomputes the others; stale when the picture changes (path, mtime, size) or the generator does (`palette::VERSION`); emptied with the thumbnails                               | ✅ unit tests; ⚠️ not yet watched under Tauri                                              |
| WAL-17 | Choose how the wallpaper is set, in the general settings: found, a named tool, or **the reader's own command** (`{path}`, `{fit}`; run without a shell) — what makes it work on any Linux. Saved with the show, since the rotation runs with no window; the button and the rotation use the same choice                                           | ✅ unit tests; DankMaterialShell confirmed on the bench (niri); the other adapters not run |
| WAL-18 | The rotation sets the desktop wallpaper and says what came of it, under the show: what set it, or why it could not and where to choose                                                                                                                                                                                                            | ✅ unit tests; ⚠️ not yet watched rotating under Tauri                                     |
| WAL-19 | The groups that follow the show — each change of image gives them its colours, and no other group is touched — are chosen on the show's own line, at its end, as toggles; there is no separate panel for it                                                                                                                                       | ✅                                                                                         |
| WAL-20 | A group given other colours — another palette, a rainbow, a fixed colour, a picture applied by hand — stops following the show, or the next picture would undo the choice. Motion, brightness and the palette's drift and repeats are not colours and leave the following alone. The backend keeps the rule, whatever screen the change came from | ✅                                                                                         |
| WAL-21 | A group that starts following takes the picture on the desktop at once, not at the next change                                                                                                                                                                                                                                                    | ✅                                                                                         |
| WAL-22 | A group that stops following — from the show or from the group — keeps the last picture's colours; nothing is restored                                                                                                                                                                                                                            | ✅                                                                                         |
| WAL-23 | A group's card on the dashboard says when it takes its colours from the show, with a link to it                                                                                                                                                                                                                                                   | ✅                                                                                         |
| WAL-24 | The show has a player's transport on its line — first, previous, play/pause, next, last. A move changes the picture now (desktop and followers included) and gives it a whole interval; first, previous and last go by the list, next is the rotation's own; a paused show still moves. Play is the same state as "Rotate the show"               | ✅                                                                                         |

## 7. External control (MCP)

| ID    | Requirement                                                                                                                     | State |
| ----- | ------------------------------------------------------------------------------------------------------------------------------- | ----- |
| MCP-1 | An MCP server inside the process exposes the application's own commands (groups list/create/remove/members, colour, start/stop) | ✅    |
| MCP-2 | Bound to loopback only — exposing it to a network is an authentication decision deliberately not taken                          | ✅    |
| MCP-3 | A change made over MCP and one made in the window are immediately true for both (same `RazerState`, no second implementation)   | ✅    |

## 8. Appearance and lifecycle

| ID    | Requirement                                                                                                                                                                                                                                                                                      | State                                                                |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| APP-1 | The interface theme adopts the hardware's colour (the chosen group, APP-8) — hue and chroma only, never lightness; every text stays ≥ 4.5:1 WCAG                                                                                                                                                 | ✅ (which group wins: open question)                                 |
| APP-2 | A pulsing ambience does not make the interface breathe (only the colour channel is read)                                                                                                                                                                                                         | ✅                                                                   |
| APP-3 | Closing the window hides it; the engine keeps running (tray application)                                                                                                                                                                                                                         | ✅ (tray absent on some tiling compositors)                          |
| APP-4 | Quit darkens every device before the process exits, bounded by 5 s                                                                                                                                                                                                                               | ⚠️ darken fails on devices without static chroma — ticket `0014`, P0 |
| APP-5 | Relaunching the binary reveals the running instance                                                                                                                                                                                                                                              | ✅                                                                   |
| APP-6 | A missing daemon never blocks the window; reconnection to a daemon started later                                                                                                                                                                                                                 | ⚠️ window ✅, reconnection ❌ — ticket `0011`                        |
| APP-7 | Interface language chosen and acted on                                                                                                                                                                                                                                                           | ❌ recorded only, `en` only, not persisted                           |
| APP-8 | The reader chooses which group the interface takes its colour from — a third control on the group's card, beside run and remove; one group always does, the first until another is chosen or once the chosen one is removed. A group following the show makes the interface follow it too. Saved | ✅                                                                   |

## 9. Engineering requirements (non-negotiable)

| ID     | Requirement                                                                                                            | State                                                   |
| ------ | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| DEVX-1 | Every feature works in browser/mock mode — the primary development mode; extending the mock is part of the feature     | ✅ enforced                                             |
| DEVX-2 | Every value crossing a boundary (IPC, disk, network, localStorage) is validated before use                             | ⚠️ store-side validators partly pending (ticket `0003`) |
| DEVX-3 | The TS ↔ Rust contract (`BackendCommands`, `BackendEvents`) is typed end to end; an incomplete mock is a compile error | ⚠️ hand-written mirror, no typecheck target             |
| DEVX-4 | The Rust backend is testable without hardware (real daemon against fake devices)                                       | ✅                                                      |
| DEVX-5 | Windows (REST) compiles and works                                                                                      | ⚠️ never compiled in CI, presumed stale                 |

## 10. Out of scope / to decide

- Live refresh of achieved Hz on the cards (today: on reload) — ticket `0002`.
- Resubscribing to hotplug after a daemon restart without relaunching — ticket `0011`.
- Presence tracking (DEC-12): the backend would own a registry fed by the
  initial enumeration, the hotplug signals and the sweeps, and push it as one
  event; the tiles of absent participants would be dimmed instead of driven
  into the void. A Twinkly streamed over UDP gives no error when it is
  unplugged, which is why today it stays shown as if it were driven.
- Choosing the palette style from the interface (today a constant, `vivid`).
- ⚠️ **Wallpaper adapters (WAL-4/17) must be tested** on each desktop. Only
  DankMaterialShell has been run (niri bench). Cinnamon, MATE, LXQt, sway and
  awww are new and written from their documentation; GNOME, KDE, XFCE, swww,
  hyprpaper and feh were never run either. Other shells (Noctalia, Caelestia,
  HyprPanel…) are covered only by the reader's own command for now.
- ⚠️ **Display detection (DEC-13/14) must be tested.** Only niri has been run,
  on the bench. Hyprland, sway, KDE and X11 are parsed from documented output
  and have never met the real program; each needs a session to confirm the
  command, the shape and the switched-off case. **GNOME first**: it is one of
  the most widely used desktops and today it gets no list at all — Mutter has
  no command line for it, only `org.gnome.Mutter.DisplayConfig.GetCurrentState`
  over D-Bus, which the backend already speaks (zbus).
- Displays (DEC-13): The list could
  also let the show preview (WAL-13) use the screen each wallpaper actually
  goes to, rather than the one the window is on.
- Macros, on-board profiles, firmware updates: not planned.

---

_Visual counterparts: the architecture overview and the per-feature diagrams
(engine, Twinkly control, discovery/hotplug) are generated under `.archify/`
and cited line by line against commit `6f08ba2`._
