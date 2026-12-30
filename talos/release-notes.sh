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

notes="talos/release-notes/$tag.md"
notes_size=0
if [[ -s "$notes" ]]; then
  echo
  cat "$notes"
  notes_size=$(wc -c < "$notes")
fi

# Only sync merges carry this trailer. Manual patch releases keep their reviewed notes.
if [[ "$(git show -s --format='%(trailers:key=Talos-Release,valueonly)' "$COMMIT")" == "$tag" ]]; then
  previous=$(git show "$COMMIT^1:talos/upstream" | cut -d' ' -f1)
  url="https://github.com/pingdotgg/t3code/releases/tag/$upstream"
  cat <<NOTES

## Upstream update

Updated T3 Code from $previous to [$upstream]($url).
NOTES

  # Keep the highlights before the upstream commit list. Reserve room for Talos.
  limit=$((125000 - 3000 - notes_size))
  if (( limit > 0 )) && body=$(gh api "repos/pingdotgg/t3code/releases/tags/$upstream" |
    jq -er --arg tag "$upstream" --argjson limit "$limit" '
      select(.tag_name == $tag and .draft == false and .prerelease == false)
      | .body // ""
      | sub("<details\\b.*"; ""; "im")
      | if length > $limit then .[:$limit] | sub("[^\\n]*$"; "") + "\n*Excerpt. See the original release for more.*" else . end
      | select(test("\\S"))'); then
    printf '\n<details>\n<summary>View T3 Code %s highlights</summary>\n\n%s\n\n</details>\n' "$upstream" "$body"
  else
    echo "Upstream changelog unavailable. Keeping the original release link." >&2
  fi
fi

cat <<NOTES

## Standalone server

Install the Talos CLI with [install.sh]($base/install.sh) on macOS or Linux, or [install.ps1]($base/install.ps1) on Windows. The desktop app includes its own server.

## Build

Talos $tag · [$COMMIT](https://github.com/rjschie/talos/commit/$COMMIT)

Based on [T3 Code $upstream](https://github.com/pingdotgg/t3code/commit/$revision). Talos is an independent fork.
NOTES
