#!/usr/bin/env bash
set -euo pipefail
: "${VERSION:?}" "${COMMIT:?}" "${GH_TOKEN:?}"
repo=rjschie/talos
tag="v$VERSION"
[[ "$GITHUB_REPOSITORY" == "$repo" && "$GITHUB_REF" == refs/heads/main ]] || { echo "Expected the Talos main branch" >&2; exit 1; }
root=$PWD
current() {
  git -C "$root" fetch --no-tags "https://github.com/$repo.git" refs/heads/main
  (cd "$root" && bash talos/check-release.sh FETCH_HEAD)
  [[ "$(git rev-parse HEAD)" == "$COMMIT" ]] || { echo "Checkout differs from release commit" >&2; exit 1; }
}
current
cd release-assets
view() { gh release view "$tag" -R "$repo" --json isDraft,isPrerelease; }
if ! release=$(view); then
  notes="$root/talos/release-notes/$tag.md"
  [[ -s "$notes" ]] || notes=BUILD.txt
  gh release create "$tag" -R "$repo" --verify-tag --target "$COMMIT" --draft --prerelease \
    --title "Talos $VERSION" --notes-file "$notes"
  release=$(view)
fi

if [[ "$(jq -r .isDraft <<<"$release")" == true ]]; then
  # Upload one at a time. A retry can replace partial draft files, never public binaries.
  for file in *; do gh release upload "$tag" -R "$repo" --clobber "$file"; done
  current
  gh release edit "$tag" -R "$repo" --draft=false --prerelease --latest=false
fi
current
# A public prerelease allows unauthenticated checks before the stable feed advances.
base="https://github.com/$repo/releases/download/$tag"
verify=$(mktemp -d)
trap 'rm -rf "$verify"' EXIT
curl -fsSL --retry 5 --retry-all-errors "$base/BUILD.txt" | cmp - BUILD.txt
curl -fsSL --retry 5 --retry-all-errors "$base/SHA256SUMS" > "$verify/SHA256SUMS"
for file in t3-*; do
  curl -fsSL --retry 5 --retry-all-errors "$base/$file" > "$verify/$file"
  (cd "$verify" && grep -F "  $file" SHA256SUMS | sha256sum -c -)
done
if [[ "$(jq -r .isPrerelease <<<"$release")" == true ]]; then
  current
  gh release edit "$tag" -R "$repo" --prerelease=false --latest
fi
published=$(gh api "repos/$repo/releases/latest")
jq -e --arg tag "$tag" '.tag_name == $tag and .draft == false and .prerelease == false' \
  <<<"$published" >/dev/null || { echo "GitHub latest release differs from published tag" >&2; exit 1; }

# Rehearsals can produce several different binaries with the same release name.
remove_published_copies() {
  local dir=$1 copy name digest sum
  [[ -d "$dir" && ! -L "$dir" ]] || return 0
  for copy in "$dir"/*; do
    name=${copy##*/}
    [[ -f "$copy" && ! -L "$copy" && -f "./$name" ]] || continue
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
