# Desktop colours — who follows the wallpaper

Changing the wallpaper can recolour the whole desktop — the compositor's
borders, the terminals, GTK and Qt, Neovim — but **only if something on the
machine does it**, and that something differs everywhere. Synapse does not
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
     Hyprland's colours rewritten three seconds after Synapse set the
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

| Role       | Meaning                                                                                        |
| ---------- | ---------------------------------------------------------------------------------------------- |
| `delegate` | someone else turns the wallpaper into colours; Synapse sets the wallpaper and writes no colour |
| `drive`    | nobody does; Synapse runs this tool after each wallpaper                                       |
| `advise`   | nothing can follow as things stand; the reader is told what to change                          |

⚠️ **It decides; it does not act yet.** `drive` is shown, not run. Running
matugen, setting GNOME's accent, and checking that an owner really did its
part are requirements THM-5 to THM-7.

## Adding a strategy

1. A file in `libs/theming/src/strategies/`, implementing `Strategy`:
   `kind`, `label`, `examine(&Context) -> Verdict`, `role(&Context) -> Role`.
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
