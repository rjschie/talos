#!/usr/bin/env bash
set -euo pipefail
: "${VERSION:?}" "${COMMIT:?}" "${GH_TOKEN:?}"
repo=rjschie/talos
tag="v$VERSION"
[[ "$GITHUB_REPOSITORY" == "$repo" && "$GITHUB_REF" == refs/heads/main ]]
current() {
  [[ "$(gh api "repos/$repo/git/ref/heads/main" --jq .object.sha)" == "$COMMIT" ]] || {
    echo "Main moved. Refusing to advertise a stale release." >&2
    exit 1
  }
}
current
cd assets
view() { gh release view "$tag" -R "$repo" --json isDraft,isPrerelease,targetCommitish; }
if ! release=$(view); then
  gh release create "$tag" -R "$repo" --target "$COMMIT" --draft --prerelease \
    --title "Talos $VERSION" --notes-file BUILD.txt
  release=$(view)
fi
[[ "$(jq -r .targetCommitish <<<"$release")" == "$COMMIT" ]]
if [[ "$(jq -r .isDraft <<<"$release")" == true ]]; then
  # Upload one at a time. A retry can replace partial draft files, never public binaries.
  for file in *; do gh release upload "$tag" -R "$repo" --clobber "$file"; done
  current
  gh release edit "$tag" -R "$repo" --draft=false --prerelease --latest=false
fi
[[ "$(gh api "repos/$repo/git/ref/tags/$tag" --jq .object.sha)" == "$COMMIT" ]]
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
[[ "$(gh api "repos/$repo/releases/latest" --jq .tag_name)" == "$tag" ]]
