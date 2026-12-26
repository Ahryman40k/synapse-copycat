# Getting started

## What you need

Moodlight talks to Razer hardware through the **OpenRazer** daemon. Install it
from your distribution, add yourself to the `plugdev` group, and log back in.

You do **not** need hardware to run the application — see
[without a device](#without-a-device) below.

## Running it

To install a package rather than build from the sources, see
[installing](./install).

```sh
pnpm install
pnpm exec nx run synapse:tauri     # the desktop application
pnpm exec nx serve synapse         # the interface alone, in a browser
```

The browser command needs no daemon and no device: it runs against an in-memory
backend with a few invented peripherals. It is how most of the interface is
built.

## Your first group

On a first run, everything found goes into one group called **All devices**,
already drawing. There is nothing to set up before something happens.

From there:

- **Change the ambience** — open the group's settings from the line under the
  preview. Pick a colour source, a motion and a brightness; the preview follows
  as you go.
- **Rename it** — click the title.
- **Stop it** — the switch at the top right. Stopping leaves the last frame on
  the devices; going dark is a different request.

## Making another group

The **New group** button at the bottom of the dashboard asks for a name and
nothing else. It arrives empty and stopped — what goes in it and whether it
draws are the next two decisions, and both are one gesture away on the card that
just appeared.

## Moving devices between groups

Drag a device's tile onto another group. Dropping it into the tray at the bottom
takes it out of every group, which is a legitimate arrangement — an unlit
keyboard while the rest of the desk breathes.

**Without a pointer:** every tile has a small handle. Press it to pick the
device up, then press **Place here** on the group you want. The platform offers
no keyboard equivalent for dragging, so this is not a convenience — without it
the feature would exist only for people holding a mouse.

## Looking at one device

Click a tile. The dialog shows what the device is, what the engine is making of
it — `In Desk, showing the full picture at 30 Hz` — and its own settings page.

## When the wallpaper does not change

Linux has no one way to set a wallpaper: whatever draws your desktop decides.
The show finds the usual ones by itself; **Settings → Desktop wallpaper** says
which it found, lets you name another, or takes a command of your own
(`{path}` where the picture goes). When a picture of the show could not reach
the desktop, the line under the show says why.

What each desktop needs, should you have to choose:

| Desktop                     | How it is set                                                                                         |
| --------------------------- | ----------------------------------------------------------------------------------------------------- |
| GNOME                       | GSettings — and the dark variant separately, or switching theme brings the old one back.              |
| KDE Plasma                  | No setting to write: a Plasma script, evaluated by the shell over DBus.                               |
| XFCE                        | `xfconf-query`, once per monitor and per workspace — the property path contains both.                 |
| Cinnamon, MATE              | GSettings, each under its own schema — not GNOME's.                                                   |
| LXQt, sway                  | `pcmanfm-qt`, and sway's own `output * bg`.                                                           |
| DankMaterialShell           | A shell that draws its own wallpaper over a bare compositor (niri, Hyprland, sway) — through its IPC. |
| awww (swww), hyprpaper, feh | Their own client, each different — and the daemon has to be running, not just installed.              |
| Anything else               | Your own command, in the settings.                                                                    |

⚠️ Having the program is not enough for GNOME, Cinnamon and MATE. `gsettings`
ships with glib and is on machines that have never run GNOME; writing GNOME's
key there changes nothing anyone can see. So the desktop has to be the one
running, which is read from `XDG_CURRENT_DESKTOP`.

**The desktop decides first.** On GNOME, KDE, XFCE, Cinnamon, MATE and LXQt
only the desktop's own way is used, even when DankMaterialShell, swww or
hyprpaper are running too: what they draw goes on a layer that desktop never
shows. DankMaterialShell's systemd unit, for one, starts with every session —
on GNOME it used to take the picture, say yes, and change nothing. To force
another tool anyway, name it in the settings.

## When the desktop's colours do not follow

Settings → **Desktop colours** says who, on this machine, turns the wallpaper
into the desktop's colours — and how it decided, line by line.

- **DankMaterialShell** does it in its **dynamic** theme: choose it in DMS's
  own settings (Theme & Colours). On a fixed theme the wallpaper changes and
  the colours stay.
  DMS only follows the pictures it draws itself: under **Desktop wallpaper**,
  keep DankMaterialShell. After each wallpaper the page says whether DMS was
  seen rewriting its colours — or which tool set the picture behind its back.
- **KDE Plasma** does it with "Accent colour from wallpaper" (System Settings ›
  Colours & Themes).
- With **neither**, matugen can do it, given templates in
  `~/.config/matugen/config.toml` — Moodlight will run it (not yet: today it
  only says so).

[How the decision is made](/technical/theming).

## Without a device

Two ways, both real:

**In a browser.** `nx serve synapse` runs the whole interface against an
in-memory backend. Every feature has to work there; it is the primary
development mode.

**Against a fake daemon.** OpenRazer ships a fake driver, and the repository has
a script that runs the real daemon against it — no hardware, no kernel module,
no root:

```sh
apps/synapse/src-tauri/scripts/openrazer-fake.sh start
pnpm exec nx run synapse:tauri
```

⚠️ A fake device says yes to everything. It proves the shape of the calls and
the capability discovery — never the latency, the firmware, the wireless link,
or what a frame actually looks like.
