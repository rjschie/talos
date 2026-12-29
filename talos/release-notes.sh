#!/bin/bash
set -euo pipefail
: "${VERSION:?}" "${COMMIT:?}"
read -r upstream revision < talos/upstream
tag="v$VERSION"
base="https://github.com/rjschie/talos/releases/download/$tag"
cat <<NOTES
## Download Talos $VERSION

**[macOS · Apple silicon]($base/Talos-$VERSION-arm64.dmg)** | **[Windows · x64]($base/Talos-$VERSION-x64.exe)** | **[Linux · AppImage]($base/Talos-x86_64.AppImage)** | **[Debian / Ubuntu · x64]($base/Talos-$VERSION-amd64.deb)**

The Mac app is signed and notarized. The Windows installer is unsigned. Both Linux downloads are for x64. [Verify a download]($base/SHA256SUMS).
NOTES

if [[ -s "talos/release-notes/$tag.md" ]]; then
  echo
  cat "talos/release-notes/$tag.md"
fi

cat <<NOTES

## Standalone server

Install the Talos CLI with [install.sh]($base/install.sh) on macOS or Linux, or [install.ps1]($base/install.ps1) on Windows. The desktop app includes its own server.

## Build

Talos $tag · [$COMMIT](https://github.com/rjschie/talos/commit/$COMMIT)

Based on [T3 Code $upstream](https://github.com/pingdotgg/t3code/commit/$revision). Talos is an independent fork.
NOTES
