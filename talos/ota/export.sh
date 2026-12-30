#!/bin/bash
set -euo pipefail
if [[ "$MODE" == rollback ]]; then
  echo "publish=true" >> "$GITHUB_OUTPUT"
  exit 0
fi
export APP_VARIANT=production TALOS_IOS_OTA=1 EXPO_NO_TELEMETRY=1
T3CODE_MOBILE_VERSION=$(jq -er '.version' <<< "$BASELINE")
export T3CODE_MOBILE_VERSION
node talos/prepare.cjs
cd apps/mobile
export NODE_ENV=production
fingerprint_ios() {
  node_modules/.bin/expo-updates fingerprint:generate --platform ios --workflow managed | jq -er '.hash | select(test("^[a-f0-9]{40}$"))'
}
fingerprint=$(fingerprint_ios)
linux=$(jq -r .linux <<< "$BASELINE")
[[ "$MODE" == check || "$linux" =~ ^[a-f0-9]{40}$ ]]
if [[ "$fingerprint" != "$linux" && "$MODE" != stable && "$MODE" != check ]]; then
  echo "::error::Native iOS changes require a new TestFlight build and baseline."
  exit 1
fi
# Detect native changes with the installed version so a tag alone never forces a rebuild.
if [[ "$MODE" == stable && "$fingerprint" != "$linux" ]]; then
  [[ "$STABLE_TAG" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
  T3CODE_MOBILE_VERSION=${STABLE_TAG#v}
  fingerprint=$(fingerprint_ios)
  [[ "$fingerprint" != "$linux" ]]
fi
echo "Linux iOS fingerprint $fingerprint" | tee -a "$GITHUB_STEP_SUMMARY"
echo "iOS marketing version $T3CODE_MOBILE_VERSION" | tee -a "$GITHUB_STEP_SUMMARY"
node_modules/.bin/expo export --platform ios --output-dir "$RUNNER_TEMP/ios" --max-workers 3
cd ../..
digest=$(node --input-type=module -e '
  import {pack} from "./talos/ota/package.mjs";
  console.log(pack(process.env.RUNNER_TEMP + "/ios", "ios-ota", process.env.T3CODE_MOBILE_VERSION));
')
echo "iOS payload $digest" | tee -a "$GITHUB_STEP_SUMMARY"
[[ "$MODE" != check ]] || exit 0
if [[ "$MODE" == republish && "$GITHUB_EVENT_NAME" == workflow_dispatch ]]; then
  echo "publish=true" >> "$GITHUB_OUTPUT"
  exit 0
fi
latest=$(curl -fsSL --retry 3 https://github.com/rjschie/talos-ota/releases/latest/download/update.json)
runtime=$(jq -er .runtime <<< "$BASELINE")
previous=$(jq -r --arg runtime "$runtime" '.body | fromjson | select(.runtimeVersion == $runtime) | .metadata.digest // "rollback"' <<< "$latest")
if [[ "$previous" == rollback && "$MODE" == stable ]]; then
  echo "Rollback active. Resume with manual publication." >> "$GITHUB_STEP_SUMMARY"
elif [[ "$fingerprint" != "$linux" ]]; then
  [[ "$MODE" == stable ]]
  jq -n --arg sha "$(git rev-parse HEAD)" --arg linux "$fingerprint" --arg digest "$digest" \
    --arg version "$T3CODE_MOBILE_VERSION" --argjson baseline "$BASELINE" '{version:$version,sha:$sha,linux:$linux,digest:$digest,baseline:$baseline}' > testflight.json
  echo "native=true" >> "$GITHUB_OUTPUT"
  echo "Queued internal TestFlight build for $STABLE_TAG in Xcode Cloud" >> "$GITHUB_STEP_SUMMARY"
elif [[ "$digest" == "${previous:-$(jq -r .digest <<< "$BASELINE")}" ]]; then
  echo "No iOS change" >> "$GITHUB_STEP_SUMMARY"
else
  echo "publish=true" >> "$GITHUB_OUTPUT"
fi
