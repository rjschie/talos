#!/bin/bash
set -euo pipefail
umask 077
[[ "$CI_WORKFLOW" == TalosIOSRelease && "$CI_BRANCH" =~ ^talos-cloud-ios-(verify|ship)-[0-9]+-[0-9]+$ ]]
mode=${BASH_REMATCH[1]}
[[ "$(git rev-parse HEAD)" == "$CI_COMMIT" && -z ${CI_PULL_REQUEST_NUMBER:-} ]]
token=${GITHUB_RELEASE_TOKEN:-${TALOS_DRAFT_TOKEN:?}}
key=${TALOS_NOTARY_BASE64:?}
identity=${TALOS_IOS_P12_BASE64:?}
identity_password=${TALOS_IOS_P12_PASSWORD:?}
unset TALOS_IOS_P12_BASE64 TALOS_IOS_P12_PASSWORD
unset TALOS_P12_BASE64 TALOS_P12_PASSWORD GITHUB_RELEASE_TOKEN TALOS_DRAFT_TOKEN TALOS_NOTARY_BASE64
work=$(mktemp -d)
trap 'security delete-keychain "$work/ios.keychain-db" 2>/dev/null || true; rm -rf "$work"' EXIT
export GH_REPO=rjschie/talos
export PATH="$work/node/bin:/opt/homebrew/bin:$PATH"
brew install jq gh cocoapods
gh_api() { GH_TOKEN="$token" gh "$@"; }
draft() {
  gh_api release view "$CI_BRANCH" --json isDraft,targetCommitish,body |
    jq -er --arg sha "$CI_COMMIT" 'select(.isDraft and .targetCommitish == $sha) | .body | fromjson'
}
request=$(draft)
export TALOS_APPLE_TEAM_ID
TALOS_APPLE_TEAM_ID=$(jq -er '.team | select(test("^[A-Z0-9]{10}$"))' <<<"$request")
version=$(jq -er .version <<<"$request")
[[ $(jq -r .mode <<<"$request") == "$mode" ]]
mkdir "$work/node"
archive=node-v26.15.1-darwin-arm64.tar.gz
curl -fsSL --retry 3 "https://nodejs.org/dist/v26.15.1/$archive" -o "$work/$archive"
echo "61736b6519adcc3142aba5a7cffe0763cd750f96b58a27ea4c95f109d9fe6515  $work/$archive" | shasum -a 256 -c -
tar -xzf "$work/$archive" -C "$work/node" --strip-components=1
npm install --prefix "$work/node" -g "$(node -p 'require("./package.json").packageManager')"
# Homebrew isolates CocoaPods' xcodeproj gem from the system Ruby.
export PATH="$(brew --prefix ruby)/bin:$PATH"
export GEM_PATH="$(brew --prefix cocoapods)/libexec:$(gem env gempath)"
ruby -rxcodeproj -e 'puts Xcodeproj::VERSION'
export TALOS_ASC_KEY_PATH="$work/AuthKey_${APPLE_API_KEY_ID:?}.p8"
printf %s "$key" | base64 -D > "$TALOS_ASC_KEY_PATH"
unset key
apple() { node talos/ota/testflight.mjs "$@"; }
highest=$(apple highest)
[[ "$highest" =~ ^[0-9]+$ ]]
build=$((highest+1))
source talos/xcloud/ios-signing.sh
install_ios_identity
unset identity identity_password
bash talos/testflight.sh "$version" "$build"
out="$HOME/Library/Application Support/TalosBuilder/ios/build$build"
runtime=$(jq -er .hash "$out/runtime.json")
[[ "$(draft)" == "$request" ]]
if [[ "$mode" == ship ]]; then
  [[ "$(gh_api release view --json tagName --jq .tagName)" == "$(jq -er .tag <<<"$request")" ]]
  [[ "v$version" == "$(jq -er .tag <<<"$request")" ]]
  [[ "$(apple highest)" == "$highest" ]]
  [[ "$runtime" != "$(jq -er .runtime <<<"$request")" ]]
  bash talos/export-ios.sh "$out" "$version" "$build" --upload
  for ((i=0; i<60; i++)); do
    state=$(apple check "$build" "$version")
    echo "Build $build $state"
    [[ "$state" != IN_BETA_TESTING ]] || break
    if [[ "$state" == unassigned ]]; then apple distribute "$build" "$version"; fi
    sleep 20
  done
  [[ "$state" == IN_BETA_TESTING ]]
fi
jq -n --arg runtime "$runtime" --arg sha "$CI_COMMIT" --arg mode "$mode" --argjson build "$build" \
  '{runtime:$runtime,sha:$sha,mode:$mode,build:$build}' > "$work/ios.json"
gh_api release upload "$CI_BRANCH" "$work/ios.json"
