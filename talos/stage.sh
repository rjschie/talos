#!/usr/bin/env bash
set -euo pipefail
: "${VERSION:?}" "${COMMIT:?}"
bash talos/check-release.sh HEAD
[[ "$COMMIT" == "$(git rev-parse HEAD)" ]] || { echo "Checkout differs from release commit" >&2; exit 1; }
read -r upstream revision <talos/upstream
[[ "$upstream" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ && "$revision" =~ ^[a-f0-9]{40}$ ]] || { echo "Invalid upstream pin" >&2; exit 1; }
mkdir release-assets
for file in incoming/{desktop-*,server-*}/*; do
  [[ -s "$file" && -f "$file" && ! -L "$file" && ! -e "release-assets/${file##*/}" ]] || { echo "Invalid or duplicate release asset: $file" >&2; exit 1; }
  mv "$file" release-assets/
done
cd release-assets
servers=(t3-"$VERSION"-{linux-x64,linux-arm64,darwin-arm64}.tar.gz t3-"$VERSION"-win32-x64.zip)
installers=(Talos-"$VERSION"-arm64.{zip,dmg} Talos-"$VERSION"-x64.exe)
feeds=(latest.yml latest-linux.yml latest-mac.yml)
expected=("${servers[@]}" "${installers[@]}" "${installers[@]/%/.blockmap}" "${feeds[@]}" Talos-x86_64.AppImage Talos-"$VERSION"-amd64.deb install.sh install.ps1)
for file in "${expected[@]}"; do
  [[ -s "$file" ]] || { echo "Missing $file" >&2; exit 1; }
done
actual=(*)
[[ ${#actual[@]} == ${#expected[@]} ]] || { echo "Unexpected release asset count" >&2; exit 1; }
for feed in "${feeds[@]}"; do
  tr -d "\r" < "$feed" | grep -Fx "version: $VERSION"
done
grep -F "Talos-$VERSION-arm64.zip" latest-mac.yml
grep -F "Talos-$VERSION-x64.exe" latest.yml
grep -F "Talos-x86_64.AppImage" latest-linux.yml
printf 'Talos %s\nCommit %s\nUpstream %s %s\n' "$VERSION" "$COMMIT" "$upstream" "$revision" >BUILD.txt
sha256sum -- * >SHA256SUMS
sha256sum --check SHA256SUMS
