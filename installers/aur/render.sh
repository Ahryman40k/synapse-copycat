#!/usr/bin/env bash
# Renders the AUR packages into dist/installers/aur/<package>/, ready to be
# copied into the AUR git repositories and pushed.
#
#   render.sh                 the -bin package points at the GitHub release
#   render.sh --local         … at the .deb in dist/, to try it with makepkg
#
# The version comes from tauri.conf.json, the checksum from the .deb that
# installer-deb:package built — the same file the release uploads.
set -euo pipefail

root=$(git rev-parse --show-toplevel)
version=$(sed -n 's/^\t"version": "\(.*\)",$/\1/p' "${root}/apps/synapse/src-tauri/tauri.conf.json")
deb="${root}/dist/apps/.target/release/bundle/deb/synapse-copycat_${version}_amd64.deb"
out="${root}/dist/installers/aur"

[[ -n "${version}" ]] || { echo "render: no version in tauri.conf.json" >&2; exit 1; }
[[ -f "${deb}" ]] || { echo "render: ${deb} is missing — run installer-deb:package" >&2; exit 1; }

if [[ "${1:-}" == "--local" ]]; then
  source="file://${deb}"
else
  source='https://github.com/Ahryman40k/synapse-copycat/releases/download/v${pkgver}/synapse-copycat_${pkgver}_amd64.deb'
fi
sha=$(sha256sum "${deb}" | cut -d' ' -f1)

rm -rf "${out}"
mkdir -p "${out}/synapse-copycat-bin" "${out}/synapse-copycat-git"
sed -e "s/@VERSION@/${version}/" -e "s/@SHA256@/${sha}/" -e "s|@SOURCE@|${source}|" \
  "${root}/installers/aur/synapse-copycat-bin/PKGBUILD.in" >"${out}/synapse-copycat-bin/PKGBUILD"
cp "${root}/installers/aur/synapse-copycat-git/PKGBUILD" "${out}/synapse-copycat-git/PKGBUILD"

# .SRCINFO is what the AUR reads; only makepkg writes it faithfully.
if command -v makepkg >/dev/null; then
  for pkg in synapse-copycat-bin synapse-copycat-git; do
    (cd "${out}/${pkg}" && makepkg --printsrcinfo >.SRCINFO)
  done
else
  echo "render: makepkg not found — .SRCINFO not written" >&2
fi
echo "render: ${out} (${version}, ${sha})"
