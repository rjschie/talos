#!/usr/bin/env bash
set -euo pipefail
: "${VERSION:?}" "${COMMIT:?}"
bash talos/check-release.sh HEAD
[[ "$COMMIT" == "$(git rev-parse HEAD)" ]] || { echo "Checkout differs from release commit" >&2; exit 1; }
servers=(talos-"$VERSION"-{linux-x64,linux-arm64,darwin-arm64}.tar.gz talos-"$VERSION"-win32-x64.zip)
installers=(Talos-"$VERSION"-arm64.{zip,dmg} Talos-"$VERSION"-x64.exe)
feeds=(latest.yml latest-linux.yml latest-mac.yml)
expected=("${servers[@]}" "${installers[@]}" Talos-"$VERSION"-{arm64.zip,x64.exe}.blockmap "${feeds[@]}" Talos-x86_64.AppImage Talos-"$VERSION"-amd64.deb install.sh install.ps1)
url=$(gh release view "v$VERSION" -R rjschie/talos --json apiUrl --jq .apiUrl)
gh api "$url" | jq -er --arg tag "v$VERSION" --args '
  select(.draft and .tag_name == $tag) |
  [.assets[] | select(.name != "SHA256SUMS")] |
  select((map(.name) | sort) == ($ARGS.positional | sort)) |
  select(all(.[]; .state == "uploaded" and (.digest | test("^sha256:[0-9a-f]{64}$")))) |
  sort_by(.name)[] | "\(.digest[7:])  \(.name)"' "${expected[@]}" > SHA256SUMS
