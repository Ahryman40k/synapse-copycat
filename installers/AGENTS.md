# installers/

One Nx project per Linux installer. Each owns what makes its format
different; what every format shares stays in
`apps/synapse/src-tauri/tauri.conf.json` (name, binary, description, icons).

| Project              | Produces                             | Owns                                                  |
| -------------------- | ------------------------------------ | ----------------------------------------------------- |
| `installer-deb`      | `synapse-copycat_<v>_amd64.deb`      | `tauri.deb.json` — section, `Recommends`              |
| `installer-rpm`      | `synapse-copycat-<v>-1.x86_64.rpm`   | `tauri.rpm.json` — `Recommends`                       |
| `installer-appimage` | `synapse-copycat_<v>_amd64.AppImage` | `tauri.appimage.json`                                 |
| `installer-aur`      | `dist/installers/aur/…/PKGBUILD`     | the `-bin` template, the `-git` PKGBUILD, `render.sh` |
| `linux/`             | —                                    | the `.desktop` template shared by deb, rpm and `-git` |

```sh
pnpm exec nx run installer-deb:package        # → dist/apps/.target/release/bundle/deb/
pnpm exec nx run installer-rpm:package        # → …/bundle/rpm/
pnpm exec nx run installer-appimage:package   # → …/bundle/appimage/
pnpm exec nx run installer-aur:package        # → dist/installers/aur/ (builds the deb first)
pnpm exec nx run installer-aur:verify         # makepkg the -bin package against the local deb
```

Each format target is `tauri build --bundles <format> --config <overlay>`:
Tauri merges the overlay over `tauri.conf.json`. The Rust build is shared
through `dist/apps/.target`, so the second format costs a bundling, not a
compilation. None of them is cached by Nx — it cannot see the Rust inputs.

## Traps

- **The binary is named by `mainBinaryName`.** Without it the bundler installs
  the Cargo crate's name, `/usr/bin/app`, which collides with anything.
- **AppImage needs `NO_STRIP=true` on Arch.** linuxdeploy ships an old `strip`
  that cannot read current libraries (`.relr.dyn`) and fails with nothing but
  "failed to run linuxdeploy". The target sets it.
- **An AppImage runs only where glibc is at least as new as where it was
  built.** One built on Arch does not start on Ubuntu 22.04 — release
  AppImages come from the workflow, which builds on `ubuntu-22.04`.
- **Paths in an overlay are relative to `src-tauri/`**, not to the overlay —
  hence `../../../installers/linux/…`.
- **The `-bin` checksum is the release's `.deb`**, not your local one: the
  builds are not reproducible. Push the PKGBUILD the workflow rendered.

## Releasing

1. Bump `version` in `tauri.conf.json` (and `Cargo.toml`), commit.
2. Tag `v<version>` and push the tag. `.github/workflows/release.yml` checks
   the tag against `tauri.conf.json`, builds every installer on Ubuntu 22.04,
   and attaches deb, rpm and AppImage to a **draft** release.
3. Read the draft, publish it.
4. AUR — from the workflow's `aur` artifact, for each package:
   ```sh
   git clone ssh://aur@aur.archlinux.org/synapse-copycat-bin.git
   cp aur/synapse-copycat-bin/PKGBUILD synapse-copycat-bin/
   cd synapse-copycat-bin && makepkg --printsrcinfo > .SRCINFO
   git commit -am "v<version>" && git push
   ```
   `-git` follows the default branch by itself and needs a push only when its
   PKGBUILD changes.

## Not here, and why

- **Flatpak / Snap** — the sandbox stands between the application and
  everything it drives: OpenRazer's D-Bus name, the wallpaper commands of the
  host (`gsettings`, `dms`, `swww`…, which would all go through
  `flatpak-spawn --host`), `/proc` for detecting daemons. Doable, a project of
  its own.
- **A Launchpad PPA** — builds from source on Launchpad's machines, without
  network for pnpm or cargo. The release `.deb` covers Ubuntu.
- **Windows / macOS** — the Windows backend is not compiled in CI
  (requirements DEVX-5).
