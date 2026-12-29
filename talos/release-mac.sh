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
run=$(gh api -H 'X-GitHub-Api-Version: 2026-03-10' "repos/$repo/actions/workflows/talos-release.yml/dispatches" \
  -f ref=main -f "inputs[version]=$VERSION" -f "inputs[commit]=$COMMIT" --jq .workflow_run_id)
[[ "$run" =~ ^[0-9]+$ ]] || { echo "Invalid workflow run ID" >&2; exit 1; }
echo "https://github.com/$repo/actions/runs/$run"
bash talos/build-mac.sh
gh run watch "$run" -R "$repo" --exit-status --interval 30
mkdir -p incoming/{desktop-mac,server-darwin-arm64}
cp release/Talos-"$VERSION"-arm64.{dmg,zip}{,.blockmap} release/latest-mac.yml incoming/desktop-mac/
cp release-cli/t3-"$VERSION"-darwin-arm64.tar.gz incoming/server-darwin-arm64/
gh run download "$run" -R "$repo" --dir incoming --pattern 'desktop-*' --pattern 'server-*'
bash talos/stage.sh
GITHUB_REPOSITORY=$repo GITHUB_REF=refs/heads/main GH_TOKEN="$(gh auth token -h github.com)" bash talos/publish.sh
