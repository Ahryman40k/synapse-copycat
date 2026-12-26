# Desktop colours — who follows the wallpaper

Changing the wallpaper can recolour the whole desktop — the compositor's
borders, the terminals, GTK and Qt, Neovim — but **only if something on the
machine does it**, and that something differs everywhere. Moodlight does not
guess, and it does not branch on a desktop's name: it runs one algorithm,
`libs/theming`, and shows its reasoning on the settings page.

## The algorithm, in three stages

```text
 the machine ──▶ Context ──▶ every Strategy examines it ──▶ the ORDER picks ──▶ Decision
  env, files,    plain facts   claims or passes,             the first claim     chosen, role,
  processes,     gathered once with a reason                 wins                every verdict
  PATH
```

| Stage         | Module                           | What it is                                                                                                                                             | What it may do                                                          |
| ------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| 1. Context    | `context.rs`                     | what is true: distribution, desktop, session type, DankMaterialShell and its theme mode, Plasma's accent setting, gsettings, matugen and its templates | read the machine — through a `Probe`, which tests replace with a table  |
| 2. Strategies | `strategies/*.rs`, one file each | one way the colours can follow                                                                                                                         | read the context, nothing else — no file, no process, no other strategy |
| 3. Decision   | `decide.rs`                      | the order, in one array, with the reason for each position                                                                                             | pick the first claim; keep every verdict                                |

The order is the policy:

1. **Owners of the colours** — they decide alone, since anything else would
   be a second writer on their files.
   - _DankMaterialShell, dynamic theme_ → **delegate**: DMS regenerates every
     colour from the wallpaper it draws (seen on the bench: niri's and
     Hyprland's colours rewritten three seconds after Moodlight set the
     picture through DMS).
   - _DankMaterialShell, fixed theme_ → **advise**: switch DMS to its dynamic
     theme. Asked before the desktop, because DMS draws over any compositor.
   - _Plasma, accent from wallpaper_ → **delegate**. _Plasma, fixed accent_ →
     **advise**: turn it on.
   - _GNOME accent colour_ → **drive** `gsettings`: GNOME 47+ lets in one of
     nine accent colours, nothing more.
2. **A tool, when nobody owns them** — _matugen and your templates_ →
   **drive** `matugen image <wallpaper>`. Only with a `config.toml`: without
   templates it writes nothing anyone reads.
3. **Nobody** — _Nothing follows_ always claims, so a decision is never
   empty; it says what to install.

## Three roles, and only three

Every strategy maps to a **role**, and the rest of the application branches
on the role:

| Role       | Meaning                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------ |
| `delegate` | someone else turns the wallpaper into colours; Moodlight sets the wallpaper and writes no colour |
| `drive`    | nobody does; Moodlight runs this tool after each wallpaper                                       |
| `advise`   | nothing can follow as things stand; the reader is told what to change                            |

⚠️ **`drive` is shown, not run yet.** Running matugen and setting GNOME's
accent are requirements THM-5 and THM-6.

## The proof — did the owner follow?

A strategy that delegates is a belief built from settings: DMS _says_ its
theme is dynamic. So the winner also gives its **evidence** — the files its
owner rewrites, and the wallpaper setter it sees — and after every wallpaper
Moodlight sets, `observe.rs` checks it:

| Observation   | When                                                         | What the page says                         |
| ------------- | ------------------------------------------------------------ | ------------------------------------------ |
| `followed`    | an evidence file changed after the wallpaper                 | who, and how many seconds later            |
| `notFollowed` | set through the owner, nothing changed within 10 s           | its theme may not be what its settings say |
| `bypassed`    | set by another tool than the owner's — known without waiting | which tool set it, and which one to choose |

The application's half is `src-tauri/src/desktop_colours.rs`: the rotation,
the transport and the button all call `after_wallpaper` the same way. It
decides again (a shell may have started since), watches off the async
workers, keeps the last observation in memory and pushes the whole report as
`theming_changed`.

The pure parts — `bypassed`, `changed` — take the clock and the file system
as arguments; only `watch` polls the real files, and its tests write a real
file in a temporary directory.

## The accent — Moodlight's window matches the desktop

A strategy whose owner's colours can be read also gives its **accent**: the
colour the desktop shows, and who chose it (`Strategy::accent`, default
`None`). For DMS dynamic it is the `primary` of `dms-colors.json`, read as a
fact by `Context::gather` (`Dms::primary`) — in the file's own `mode`, and only
as `#rrggbb`. DMS fixed gives none: a fixed theme never rewrites the file, so
what is there is the last dynamic scheme, not the desktop's.

`after_wallpaper` decides once more when the owner **followed**: the first
decision was read before the owner rewrote its colours, and the window wants
the new accent. The report pushed as `theming_changed` carries it.

In the window, `AmbienceTheme` gives `ThemeService` the desktop's accent when
the reader chose it and there is one, else the group's colour (APP-8). Both go
through the same palette — hue and chroma only, the tone ladder keeps the
lightness (APP-1) — so nothing about contrast changes. The choice is a window
preference (`synapse.interfaceColour`), `desktop` by default.

## Adding a strategy

1. A file in `libs/theming/src/strategies/`, implementing `Strategy`:
   `kind`, `label`, `examine(&Context) -> Verdict`, `role(&Context) -> Role`,
   and — for an owner whose work can be seen — `evidence(&Context)`; for one
   whose colours can be read, `accent(&Context)`.
2. If it needs a fact the context does not hold, add the fact to `Context`
   and read it in `Context::gather` — never in the strategy.
3. Place it in `ORDER` and write down why it sits there.
4. Add its kind to `THEMING_STRATEGIES` in
   `libs/backend-api/src/lib/models/theming.ts`, and its label to
   `mock-theming.ts`.

To see what a machine decides:

```sh
cargo run -p theming --example detect
```
