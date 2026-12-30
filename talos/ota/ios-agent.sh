#!/bin/bash
set -euo pipefail
umask 077
dir="$HOME/Library/Application Support/TalosBuilder"
store="$dir/ios"
export PATH="$dir/node/bin:$HOME/.local/share/mise/installs/ruby/3.3.9/bin:$HOME/.gem/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export GEM_HOME="$HOME/.gem" GH_REPO=rjschie/talos GH_PROMPT_DISABLED=1 GIT_TERMINAL_PROMPT=0
export TALOS_APPLE_TEAM_ID
TALOS_APPLE_TEAM_ID=$(cat "$store/team")
[[ "$TALOS_APPLE_TEAM_ID" =~ ^[A-Z0-9]{10}$ ]]
cd "$(dirname "$0")"
apple="$PWD/testflight.mjs"
if [[ ${1:-} == --check ]]; then
  for tool in node git jq pnpm pod gh safe-heavy; do
    PATH="$HOME/.local/bin:$PATH" command -v "$tool" >/dev/null
  done
  ruby -rxcodeproj -e 'puts Xcodeproj::VERSION'
  node "$apple" highest
  gh variable get TALOS_IOS_BASELINE | jq -e .version
  exit 0
fi
latest() { gh api repos/rjschie/talos/releases/latest --jq .tag_name; }
tag=$(latest)
[[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
job="$store/$tag"
[[ ! -f "$job/done" ]] || exit 0
artifact=$(gh api "repos/rjschie/talos/actions/artifacts?name=testflight-$tag" |
  jq -r '[.artifacts[] | select(.expired == false)] | max_by(.id) | .workflow_run.id // empty')
[[ -n "$artifact" ]] || exit 0
gh api "repos/rjschie/talos/actions/runs/$artifact" | jq -e --arg tag "$tag" '
  .path == ".github/workflows/talos-ota.yml" and .conclusion == "success" and
  ((.event == "workflow_dispatch" and .head_branch == "main") or
   (.event == "release" and .head_branch == $tag))' >/dev/null
mkdir -p "$job"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
gh run download "$artifact" -n "testflight-$tag" -D "$tmp"
request="$tmp/testflight.json"
sha=$(jq -er '.sha | select(test("^[0-9a-f]{40}$"))' "$request")
version=$(jq -er '.version | select(test("^[0-9]+[.][0-9]+[.][0-9]+$"))' "$request")
[[ "v$version" == "$tag" ]]
jq -e '(.linux | test("^[a-f0-9]{40}$")) and .linux != .baseline.linux and
       (.digest | test("^[a-zA-Z0-9_-]{43}$"))' "$request" >/dev/null
current() {
  [[ $(latest) == "$tag" ]] || return 1
  gh variable get TALOS_IOS_BASELINE | jq -e --slurpfile req "$request" '. == $req[0].baseline' >/dev/null || return 1
  curl -fsSL --retry 2 https://github.com/rjschie/talos-ota/releases/latest/download/update.json |
    jq -e --slurpfile req "$request" '.body | fromjson |
      .runtimeVersion != $req[0].baseline.runtime or .type != "rollBackToEmbedded"' >/dev/null
}
current
echo "$(date -u) Processing $tag at $sha"
src="$job/src"
if [[ ! -d "$src/.git" ]]; then
  git clone --single-branch --branch main --no-tags --no-checkout https://github.com/rjschie/talos.git "$src"
fi
cd "$src"
git fetch --no-tags origin main "refs/tags/$tag:refs/tags/$tag"
[[ $(git rev-parse "refs/tags/$tag^{commit}") == "$sha" ]]
git rev-list --first-parent origin/main | grep -Fx "$sha" >/dev/null
git checkout --detach "$sha"
git config --local agent.safeBuilds true
if [[ ! -s "$job/build" ]]; then
  highest=$(node "$apple" highest)
  [[ "$highest" =~ ^[0-9]+$ ]]
  for path in "$store"/build*; do
    number=${path##*/build}
    if [[ "$number" =~ ^[0-9]+$ ]] && (( number > highest )); then highest=$number; fi
  done
  echo "$((highest+1))" > "$job/build"
fi
build=$(cat "$job/build")
[[ "$build" =~ ^[1-9][0-9]*$ ]]
out="$store/build$build"
if [[ ! -f "$job/verified" ]]; then
  [[ ! -e "$out" && ! -f "$job/started" ]]
  touch "$job/started"
  TALOS_KEEP_PREVIOUS_IOS=1 "$HOME/.local/bin/safe-heavy" bash talos/testflight.sh "$version" "$build"
  echo "$sha" > "$job/verified"
fi
[[ $(cat "$job/verified") == "$sha" ]]
runtime=$(jq -er '.hash | select(test("^[0-9a-f]{40}$"))' "$out/runtime.json")
[[ "$runtime" != "$(jq -r .baseline.runtime "$request")" ]]
current
state=$(node "$apple" check "$build" "$version")
if [[ "$state" == missing ]]; then
  [[ ! -f "$job/uploaded" ]] || exit 0
  [[ ! -f "$job/uploading" ]]
  touch "$job/uploading"
  bash talos/export-ios.sh "$out" "$version" "$build" --upload
  touch "$job/uploaded"
  exit 0
fi
[[ -f "$job/uploaded" ]]
if [[ "$state" == unassigned ]]; then
  node "$apple" distribute "$build" "$version"
  exit 0
fi
echo "Build $build $state"
[[ "$state" == IN_BETA_TESTING ]] || exit 0
current
baseline=$(jq -c --arg runtime "$runtime" '{version,linux,digest,runtime:$runtime}' "$request")
gh variable set TALOS_IOS_BASELINE --body "$baseline"
gh variable get TALOS_IOS_BASELINE | jq -e --argjson expected "$baseline" '. == $expected'
touch "$job/done"
cd "$job"
rm -rf "$src"
echo "$(date -u) $tag internal build $build active"
