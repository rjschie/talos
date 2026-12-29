#!/bin/bash
set -euo pipefail
umask 077
export VERSION=${1:?Supply X.Y.Z} COMMIT=${2:?Supply full main SHA}
[[ $# == 2 ]] || { echo "Expected version and commit" >&2; exit 1; }
export TALOS_BUILDER="$HOME/Library/Application Support/TalosBuilder"
export PATH="$TALOS_BUILDER/node/bin:$HOME/.cargo/bin:/opt/homebrew/bin:$PATH"
export RUSTUP_TOOLCHAIN=1.95.0
repo=rjschie/talos
[[ -s "$TALOS_BUILDER/signing.json" ]] || { echo "Missing signing.json" >&2; exit 1; }
work=$(mktemp -d "$TALOS_BUILDER/build.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
export RUNNER_TEMP="$work/temp"
mkdir "$RUNNER_TEMP"
git clone --quiet --local --no-checkout . "$work/source"
cd "$work/source"
git remote remove origin
git fetch --no-tags "https://github.com/$repo.git" refs/heads/main
main=$(git rev-parse FETCH_HEAD)
git sparse-checkout set --no-cone '/*' '!/.repos/'
git checkout --quiet --detach "$main"
bash talos/check-release.sh "$main"
git checkout --quiet --detach "$COMMIT"
node talos/replay.cjs
tag="v$VERSION"
read -r upstream revision <talos/upstream
printf 'Talos %s\nCommit %s\nUpstream %s %s\n' "$VERSION" "$COMMIT" "$upstream" "$revision" > "$work/BUILD.txt"
if ! draft=$(gh release view "$tag" -R "$repo" --json isDraft --jq .isDraft); then
  notes="talos/release-notes/$tag.md"
  [[ -s "$notes" ]] || notes="$work/BUILD.txt"
  gh release create "$tag" -R "$repo" --verify-tag --target "$COMMIT" --draft \
    --title "Talos $VERSION" --notes-file "$notes"
elif [[ "$draft" != true ]]; then
  [[ "$(gh api "repos/$repo/releases/latest" --jq .tag_name)" == "$tag" ]]
  exit
fi
run=$(gh api -H 'X-GitHub-Api-Version: 2026-03-10' "repos/$repo/actions/workflows/talos-release.yml/dispatches" \
  -f ref=main -f "inputs[version]=$VERSION" -f "inputs[commit]=$COMMIT" --jq .workflow_run_id)
[[ "$run" =~ ^[0-9]+$ ]] || { echo "Invalid workflow run ID" >&2; exit 1; }
echo "https://github.com/$repo/actions/runs/$run"
bash talos/build-mac.sh
bash talos/check-release.sh HEAD
[[ "$(gh release view "$tag" -R "$repo" --json isDraft --jq .isDraft)" == true ]]
gh release upload "$tag" -R "$repo" --clobber release/Talos-"$VERSION"-arm64.{dmg,zip}{,.blockmap} \
  release/latest-mac.yml release-cli/t3-"$VERSION"-darwin-arm64.tar.gz
gh run watch "$run" -R "$repo" --exit-status --interval 10
cp "$work/BUILD.txt" BUILD.txt
bash talos/stage.sh
GITHUB_REPOSITORY=$repo GITHUB_REF=refs/heads/main bash talos/publish.sh
