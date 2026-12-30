#!/bin/bash
set -euo pipefail
: "${VERSION:?}"
files=(release/Talos-"$VERSION"-arm64.{dmg,zip}{,.blockmap}
       release/latest-mac.yml release-cli/t3-"$VERSION"-darwin-arm64.tar.gz)
for file in "${files[@]}"; do
  [[ -s "$file" && ! -L "$file" ]] || { echo "Missing $file" >&2; exit 1; }
done
shasum -a 256 "${files[@]}"
[[ ${1:-} == --upload ]] || exit 0

repo=rjschie/talos
commit=$(git rev-parse HEAD)
tag=${CI_BRANCH:?}
[[ "$commit" == "${CI_COMMIT:?}" ]]
draft=$(gh release view "$tag" -R "$repo" --json isDraft,tagName,targetCommitish,assets)
bundle=$(cat "${RUNNER_TEMP:?}/bundle-name")
jq -e --arg tag "$tag" --arg sha "$commit" --arg bundle "$bundle" '
  .isDraft and .tagName == $tag and .targetCommitish == $sha and ([.assets[].name] == [$bundle])
' <<<"$draft" >/dev/null
gh release upload "$tag" -R "$repo" "${files[@]}"
assets=$(gh release view "$tag" -R "$repo" --json assets,isDraft)
for file in "${files[@]}"; do
  sum=$(shasum -a 256 "$file")
  jq -e --arg name "${file##*/}" --arg digest "sha256:${sum%% *}" '
    .isDraft and any(.assets[]; .name == $name and .digest == $digest)
  ' <<<"$assets" >/dev/null
done
(cd release && shasum -a 256 Talos-"$VERSION"-arm64.{dmg,zip}{,.blockmap} latest-mac.yml
 cd ../release-cli && shasum -a 256 t3-"$VERSION"-darwin-arm64.tar.gz) > mac.sha256
gh release upload "$tag" -R "$repo" mac.sha256
