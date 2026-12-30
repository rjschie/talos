#!/usr/bin/env bash
set -euo pipefail
: "${VERSION:?}" "${COMMIT:?}"
repo=rjschie/talos
tag="v$VERSION"
[[ "$GITHUB_REPOSITORY" == "$repo" && ( "$GITHUB_REF" == refs/heads/main || "$GITHUB_REF" == "refs/tags/$tag" ) ]] || { echo "Expected Talos main or the matching release tag" >&2; exit 1; }
root=$PWD
current() {
  git -C "$root" fetch --no-tags "https://github.com/$repo.git" refs/heads/main
  (cd "$root" && bash talos/check-release.sh FETCH_HEAD)
  [[ "$(git rev-parse HEAD)" == "$COMMIT" ]] || { echo "Checkout differs from release commit" >&2; exit 1; }
}
current
[[ "$(gh release view "$tag" -R "$repo" --json isDraft --jq .isDraft)" == true ]]
gh release upload "$tag" -R "$repo" --clobber SHA256SUMS
current
gh release edit "$tag" -R "$repo" --draft=false --prerelease=false --latest
published=$(gh api "repos/$repo/releases/latest")
jq -e --arg tag "$tag" '.tag_name == $tag and .draft == false and .prerelease == false' \
  <<<"$published" >/dev/null || { echo "GitHub latest release differs from published tag" >&2; exit 1; }

# Rehearsals can produce several different binaries with the same release name.
remove_published_copies() {
  local dir=$1 copy name digest sum
  [[ -d "$dir" && ! -L "$dir" ]] || return 0
  for copy in "$dir"/*; do
    name=${copy##*/}
    [[ -f "$copy" && ! -L "$copy" ]] || continue
    digest=$(jq -er --arg name "$name" '
      .assets[] | select(.state == "uploaded" and .name == $name) | .digest
    ' <<<"$published") || continue
    [[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]] || continue
    sum=$(sha256sum < "$copy") || continue
    [[ "sha256:${sum%% *}" == "$digest" ]] || continue
    rm -v -- "$copy" || echo "Could not remove $copy" >&2
  done
}

[[ -n ${TALOS_BUILDER:-} ]] || exit 0
cache="${TALOS_BUILDER}/verification"
if [[ -d "$cache" && ! -L "$cache" ]]; then
  remove_published_copies "$cache"
  for rehearsal in "$cache/$tag"-*; do
    [[ -d "$rehearsal" && ! -L "$rehearsal" ]] || continue
    remove_published_copies "$rehearsal"
    for platform in "$rehearsal"/{desktop,server}-*; do
      remove_published_copies "$platform"
    done
  done
fi
