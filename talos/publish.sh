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
