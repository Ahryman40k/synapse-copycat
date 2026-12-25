# Installing

Synapse is published on the
[GitHub releases page](https://github.com/Ahryman40k/synapse-copycat/releases)
for every version, in the formats below. Whichever you pick, the application
needs the **OpenRazer daemon** to reach a Razer device — see
[what you need](./#what-you-need).

| Distribution                          | Install                                                                 |
| ------------------------------------- | ----------------------------------------------------------------------- |
| Ubuntu, Debian, Mint, Pop!\_OS, Zorin | `sudo apt install ./synapse-copycat_<version>_amd64.deb`                |
| Fedora, openSUSE, Nobara              | `sudo dnf install ./synapse-copycat-<version>-1.x86_64.rpm`             |
| Arch, Manjaro, EndeavourOS            | `paru -S synapse-copycat-bin` (release) or `synapse-copycat-git` (main) |
| Anything else                         | the AppImage: `chmod +x synapse-copycat_*.AppImage` and run it          |

::: warning Not published yet
No release has been tagged so far, and the AUR packages are not uploaded: the
packages above are built by the repository (`installers/`) and wait for the
first `v0.1.0` tag. Until then, run from the sources — see
[getting started](./#running-it).
:::

## OpenRazer

The packages **recommend** OpenRazer rather than require it: on Ubuntu it comes
from a PPA, on Fedora from openSUSE's build service, so a hard dependency would
fail to install. Install `openrazer-daemon` from
[openrazer.github.io](https://openrazer.github.io/#download), then
`sudo gpasswd -a $USER plugdev` and log back in.

The AppImage cannot declare any dependency at all.

## Finding it once installed

The menu entry is **Synapse**; the command is `synapse-copycat`. Closing the
window keeps it running in the tray — on GNOME the tray needs the
[AppIndicator extension](https://extensions.gnome.org/extension/615/appindicator-support/).
Without it, launching `synapse-copycat` again brings the running window back.
