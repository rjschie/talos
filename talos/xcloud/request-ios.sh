#!/bin/bash
set -euo pipefail
[[ "$GH_REPO" == rjschie/talos && "$COMMIT" =~ ^[a-f0-9]{40}$ ]]
[[ "$TEAM" =~ ^[0-9A-Z]{10}$ && "$MODE" =~ ^(verify|ship)$ ]]
bridge="talos-cloud-ios-$MODE-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
repo="repos/$GH_REPO"
state="$repo/contents/baseline.json"
baseline=$(gh api "$state?ref=talos-ios-state")
current=$(jq -rc '.content | gsub("[[:space:]]";"") | @base64d | fromjson' <<<"$baseline")
version=$(jq -er .version <<<"$current")
if [[ "$MODE" == ship ]]; then
  : "${APPLE_API_KEY_ID:?}" "${APPLE_API_ISSUER:?}" "${APPLE_API_KEY_BASE64:?}"
  umask 077
  export TALOS_ASC_KEY_PATH="$RUNNER_TEMP/testflight.p8"
  trap 'rm -f "$TALOS_ASC_KEY_PATH"' EXIT
  printf %s "$APPLE_API_KEY_BASE64" | base64 --decode > "$TALOS_ASC_KEY_PATH"
  unset APPLE_API_KEY_BASE64
  node talos/ota/testflight.mjs highest >/dev/null
  version=${TAG#v}
  [[ "$TAG" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ && $(gh release view --json tagName --jq .tagName) == "$TAG" ]]
  [[ "$(git rev-parse "refs/tags/$TAG^{commit}")" == "$COMMIT" ]]
  jq -e --argjson current "$current" --arg sha "$COMMIT" --arg version "$version" '
    .version == $version and .baseline == $current and .sha == $sha and .linux != $current.linux and
    (.linux | test("^[0-9a-f]{40}$")) and (.digest | test("^[A-Za-z0-9_-]{43}$"))' testflight.json >/dev/null
else
  [[ "$GITHUB_REF" == refs/heads/main && "$COMMIT" == "$GITHUB_SHA" ]]
fi
request=$(jq -c --arg version "$version" --arg team "$TEAM" --arg mode "$MODE" --arg tag "$TAG" \
  '{version:$version,runtime,team:$team,mode:$mode,tag:$tag}' <<<"$current")
gh release create "$bridge" --draft --prerelease --latest=false --target "$COMMIT" --title "$bridge" --notes "$request"
gh api -X POST "$repo/git/refs" -f ref="refs/heads/$bridge" -f sha="$COMMIT" >/dev/null
echo "Requested $bridge at $COMMIT" | tee -a "$GITHUB_STEP_SUMMARY"
for ((i=0; i<150; i++)); do
  draft=$(gh release view "$bridge" --json apiUrl,isDraft,targetCommitish,assets)
  jq -e --arg sha "$COMMIT" '.isDraft and .targetCommitish == $sha' <<<"$draft" >/dev/null
  if jq -e 'any(.assets[]; .name == "ios.json" and .state == "uploaded")' <<<"$draft" >/dev/null; then break; fi
  sleep 30
done
gh release download "$bridge" --pattern ios.json --dir "$RUNNER_TEMP"
result="$RUNNER_TEMP/ios.json"
jq -e --arg sha "$COMMIT" --arg mode "$MODE" '
  .sha == $sha and .mode == $mode and (.runtime | test("^[a-f0-9]{40}$")) and
  (.build | type == "number" and . > 0)' "$result" >/dev/null
if [[ "$MODE" == ship ]]; then
  [[ "$(gh release view --json tagName --jq .tagName)" == "$TAG" ]]
  build=$(jq -er .build "$result")
  for ((i=0; i<60; i++)); do
    status=$(node talos/ota/testflight.mjs check "$build" "$version")
    echo "Build $build $status"
    [[ "$status" != IN_BETA_TESTING ]] || break
    if [[ "$status" == unassigned ]]; then node talos/ota/testflight.mjs distribute "$build" "$version"; fi
    sleep 20
  done
  [[ "$status" == IN_BETA_TESTING ]]
  [[ "$(gh release view --json tagName --jq .tagName)" == "$TAG" ]]
  next=$(jq -c --slurpfile result "$result" '
    {linux,digest,version,runtime:$result[0].runtime,build:$result[0].build,sha}' testflight.json)
  gh api -X PUT "$state" -f branch=talos-ios-state -f sha="$(jq -r .sha <<<"$baseline")" \
    -f message="ci(ios): activate TestFlight runtime for $TAG" -f content="$(base64 <<<"$next" | tr -d '\n')" >/dev/null
  gh api "$state?ref=talos-ios-state" | jq -e --argjson next "$next" '(.content | gsub("[[:space:]]";"") | @base64d | fromjson) == $next'
fi
echo "Xcode Cloud $MODE succeeded for build $(jq .build "$result")" >> "$GITHUB_STEP_SUMMARY"
[[ "$(gh api "$repo/git/ref/heads/$bridge" --jq .object.sha)" == "$COMMIT" ]]
gh api -X DELETE "$(jq -er .apiUrl <<<"$draft")"
gh api -X DELETE "$repo/git/refs/heads/$bridge"
