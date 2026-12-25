---
name: package-desktop
description: Build the distributable Tauri desktop bundles (deb, AppImage, rpm) for the Synapse app — the Angular production build, the Rust release build and the bundler, in the right order with the right paths. Use when asked to package, bundle, produce a release artifact, or ship the app. There is no Docker in this project; this is the distribution path.
---

# Package the desktop app

This project ships a Tauri desktop bundle, not a container. There is no
Dockerfile and no container registry — the distributable artifacts are the
Linux packages produced by the Tauri bundler.

The pipeline is cross-toolchain and the two halves are wired together through
`apps/synapse/src-tauri/tauri.conf.json`, not through Nx:

```
nx run synapse:build:production      Angular → dist/apps/synapse/browser
            ↓  (tauri.conf.json → build.frontendDist)
cargo build --release                Rust  → dist/apps/.target
            ↓
tauri bundler                        → .deb / .AppImage / .rpm
```

## Run it through the installer projects

Each format is an Nx project under `installers/` — read `installers/AGENTS.md`
first, it holds the traps (binary name, `NO_STRIP` for the AppImage on Arch,
glibc reach of an AppImage, the AUR checksum).

```sh
pnpm exec nx run installer-deb:package
pnpm exec nx run installer-rpm:package
pnpm exec nx run installer-appimage:package
pnpm exec nx run installer-aur:verify     # renders the PKGBUILDs, makepkg's the -bin one
```

Each is `tauri build --bundles <format> --config installers/<format>/tauri.<format>.json`
from `apps/synapse/src-tauri`, with `CARGO_TARGET_DIR=dist/apps/.target`.
`beforeBuildCommand` runs the Angular production build first; the production
configuration swaps `src/config/app.json` for `app.production.json`, and a bad
value there boots to `APPLICATION CONFIG NOT FOUND` and nothing on screen.
Bundle budgets are enforced (1 MB initial, 8 KB per component style).

Artifacts land in `dist/apps/.target/release/bundle/{deb,rpm,appimage}/`.

## Verify the artifact

Do not report a successful package without looking inside and, when you can,
running it:

```sh
bsdtar xf <the .deb> && bsdtar tf data.tar.gz     # /usr/bin/synapse-copycat, not /usr/bin/app
```

A bundle that builds but shows a blank window is the signature of a wrong
`frontendDist` (today `../../../dist/apps/synapse/browser`, verified by a
build). ⚠️ Launching while another instance runs only reveals that one —
single-instance — and proves nothing.

## Known limitations

- **Linux only in practice.** `targets: "all"` on a Linux host produces Linux
  bundles. The Windows backend (`src-tauri/src/razer/backend/rest.rs`) is never
  compiled here and CI runs `ubuntu-latest`, so a Windows build is untested.
- **Release automation stops at a draft.** `.github/workflows/release.yml`
  builds on a `v*` tag and drafts the release; publishing it and pushing the
  AUR packages are manual (`installers/AGENTS.md`).
- **The app needs the OpenRazer daemon** at runtime on Linux. A packaged app on
  a machine without it will start and fail at `RazerState::new()`, which
  `expect()`s and therefore panics on startup. Worth knowing before shipping to
  anyone.

## Report

Say which artifacts were produced and where, whether you launched one, and
whether `frontendDist` needed correcting. If you only got as far as the Angular
build, say that — a green `cargo build` is not a verified bundle.
