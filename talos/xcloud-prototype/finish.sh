#!/bin/bash
set -euo pipefail
[[ "$COMMIT" == "$(git rev-parse HEAD)" && "$COMMIT" == "$GITHUB_SHA" ]]
[[ "$BRIDGE" == "talos-cloud-mac-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT-v$VERSION" ]]
for ((i=0; i<120; i++)); do
  draft=$(gh release view "$BRIDGE" --json apiUrl,isDraft,targetCommitish,assets)
  jq -e --arg sha "$COMMIT" '.isDraft and .targetCommitish == $sha' <<<"$draft" >/dev/null
  if jq -e 'any(.assets[]; .name == "mac.sha256" and .state == "uploaded")' <<<"$draft" >/dev/null; then
    break
  fi
  sleep 15
done
mkdir -p incoming/mac
gh release download "$BRIDGE" -D incoming/mac --pattern 'Talos-*' --pattern 'latest-mac.yml' \
  --pattern 't3-*' --pattern mac.sha256
(
  cd incoming/mac
  printf '%s\n' Talos-"$VERSION"-arm64.{dmg,zip}{,.blockmap} latest-mac.yml t3-"$VERSION"-darwin-arm64.tar.gz |
    sort | diff - <(awk '{print $2}' mac.sha256 | sort)
  sha256sum --check --strict mac.sha256
)
gh run download "$GITHUB_RUN_ID" --dir incoming --pattern 'desktop-*' --pattern 'server-*'
for archive in incoming/{mac,server-*}/t3-"$VERSION"-*; do
  name=${archive##*/}
  mv "$archive" "${archive%/*}/talos-${name#t3-}"
done
files=(incoming/desktop-{win,linux}/* incoming/server-{linux-arm64,linux-x64,win32-x64}/*
  incoming/mac/Talos-"$VERSION"-arm64.{dmg,zip,zip.blockmap}
  incoming/mac/latest-mac.yml incoming/mac/talos-"$VERSION"-darwin-arm64.tar.gz)
[[ ${#files[@]} == 16 ]]
for file in "${files[@]}"; do test -s "$file"; done

if [[ "$GITHUB_REF" == refs/heads/talos/xcloud-prototype ]]; then
  [[ "$VERSION" == 0.0.0 ]]
  echo "Verified 16 release assets. Rehearsal only."
else
  tag=v$VERSION
  [[ "$GITHUB_REF" == "refs/tags/$tag" || "$GITHUB_REF" == refs/heads/main ]]
  bash talos/check-release.sh origin/main
  bash talos/release-notes.sh > "$RUNNER_TEMP/notes.md"
  if ! gh release view "$tag" --json isDraft >/dev/null 2>&1; then
    gh release create "$tag" --verify-tag --target "$COMMIT" --draft --title "Talos $VERSION" --notes-file "$RUNNER_TEMP/notes.md"
  fi
  [[ "$(gh release view "$tag" --json isDraft --jq .isDraft)" == true ]]
  gh release upload "$tag" --clobber "${files[@]}"
  bash talos/stage.sh
  bash talos/publish.sh
fi

url=$(jq -er .apiUrl <<<"$draft")
gh api "$url" | jq -e --arg tag "$BRIDGE" '.draft and .tag_name == $tag' >/dev/null
gh api -X DELETE "$url"
[[ "$(gh api "repos/$GH_REPO/git/ref/heads/$BRIDGE" --jq .object.sha)" == "$COMMIT" ]]
gh api -X DELETE "repos/$GH_REPO/git/refs/heads/$BRIDGE"
