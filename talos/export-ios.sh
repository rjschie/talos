#!/bin/bash
set -euo pipefail
umask 077
: "${TALOS_APPLE_TEAM_ID:?Set your Apple Developer team ID}"
[[ $# == 3 || ( $# == 4 && ( $4 == --verify || $4 == --upload ) ) ]] || {
  echo "Usage: bash talos/export-ios.sh DIRECTORY VERSION BUILD [--verify|--upload]" >&2
  exit 2
}
fail() { echo "$*" >&2; exit 1; }
out=$1
version=$2
build=$3
if [[ $# == 3 ]]; then
  options="$out/ExportOptions.plist"
  plutil -create xml1 "$options"
  plutil -insert method -string app-store-connect "$options"
  plutil -insert destination -string export "$options"
  plutil -insert signingStyle -string automatic "$options"
  plutil -insert teamID -string "$TALOS_APPLE_TEAM_ID" "$options"
  plutil -insert manageAppVersionAndBuildNumber -bool false "$options"
  plutil -insert testFlightInternalTestingOnly -bool true "$options"
  auth=(-allowProvisioningUpdates)
  if [[ -n ${TALOS_ASC_KEY_PATH:-} ]]; then
    auth=()
    profiles=$(node "$(dirname "$0")/ota/testflight.mjs" profiles)
    plutil -replace signingStyle -string manual "$options"
    plutil -insert signingCertificate -string "Apple Distribution" "$options"
    plutil -insert provisioningProfiles -json "$profiles" "$options"
  fi
  xcodebuild -exportArchive -archivePath "$out/Talos.xcarchive" -exportPath "$out/export" \
    -exportOptionsPlist "$options" ${auth[@]+"${auth[@]}"}
fi
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
[[ $(plutil -extract testFlightInternalTestingOnly raw "$out/export/ExportOptions.plist") == true ]] || fail "Expected an internal TestFlight export."
cp "$out/export/Talos.ipa" "$tmp/Talos.ipa"
ditto -x -k "$tmp/Talos.ipa" "$tmp"
app="$tmp/Payload/Talos.app"
read_plist() { plutil -extract "$1" raw "$2"; }
expo="$app/Expo.plist"
[[ $(read_plist EXUpdatesEnabled "$expo") == true ]]
[[ $(read_plist EXUpdatesURL "$expo") == https://talos-ota.rjschie.workers.dev/ios ]]
[[ $(read_plist EXUpdatesCodeSigningMetadata.keyid "$expo") == main ]]
[[ $(read_plist EXUpdatesCodeSigningMetadata.alg "$expo") == rsa-v1_5-sha256 ]]
[[ $(read_plist EXUpdatesCodeSigningCertificate "$expo") == "$(cat "$(dirname "$0")/ota/certificate.pem")" ]]
[[ $(read_plist EXUpdatesConfigCodeSigningAllowUnsignedManifests "$expo" 2>/dev/null || true) != true ]]
runtime=$(read_plist EXUpdatesRuntimeVersion "$expo")
if [[ "$runtime" == file:fingerprint ]]; then runtime=$(cat "$app/EXUpdates.bundle/fingerprint"); fi
[[ "$runtime" == "$(jq -er .hash "$out/runtime.json")" ]]
[[ -s "$app/main.jsbundle" && -s "$app/EXUpdates.bundle/app.manifest" ]]
[[ "$runtime" =~ ^[a-f0-9]{40}$ ]] || fail "Missing iOS runtime fingerprint"
echo "Verified signed iOS updates for $runtime"
for target in "$app" "$app"/PlugIns/*.appex; do
  plist="$target/Info.plist"
  [[ "$(read_plist CFBundleVersion "$plist")" == "$build" ]] || fail "Unexpected build number in $plist"
  [[ "$(read_plist CFBundleShortVersionString "$plist")" == "$version" ]] || fail "Unexpected version in $plist"
  id=$(read_plist CFBundleIdentifier "$plist")
  codesign --verify --strict "$target"
  codesign -d --xml --entitlements - "$target" > "$tmp/entitlements.plist"
  [[ "$(read_plist application-identifier "$tmp/entitlements.plist")" == "$TALOS_APPLE_TEAM_ID.$id" ]] || fail "Unexpected signing team or identifier for $id"
  /usr/libexec/PlistBuddy -c 'Print :com.apple.security.application-groups:0' "$tmp/entitlements.plist" | grep -Fx group.com.rjschie.talos
  if [[ "$target" == "$app" ]]; then
    [[ "$(read_plist aps-environment "$tmp/entitlements.plist")" == production ]] || fail "Expected production push entitlement."
  fi
  echo "$id" >> "$tmp/ids"
done
printf '%s\n' com.rjschie.talos{,.sharing,.widgets} > "$tmp/expected"
LC_ALL=C sort "$tmp/ids" | diff -u "$tmp/expected" -
echo "Verified $out/export/Talos.ipa"

[[ ${4:-} == --upload ]] || exit 0
if [[ -n ${TALOS_ASC_KEY_PATH:-} ]]; then
  key_id=${APPLE_API_KEY_ID:?}
  issuer=${APPLE_API_ISSUER:?}
  export API_PRIVATE_KEYS_DIR
  API_PRIVATE_KEYS_DIR=$(dirname "$TALOS_ASC_KEY_PATH")
  cd "$tmp"
else
  signing="$HOME/Library/Application Support/TalosRelease/signing.json"
  key_id=$(jq -er '.id | select(test("^[A-Z0-9]{10}$"))' "$signing")
  issuer=$(jq -er '.issuer | strings | select(length > 0)' "$signing")
  cd "$tmp"
  export API_PRIVATE_KEYS_DIR="$tmp/private_keys"
  mkdir "$API_PRIVATE_KEYS_DIR"
  security find-generic-password -s talos-notary -a "$key_id" -w |
    base64 -D > "$API_PRIVATE_KEYS_DIR/AuthKey_$key_id.p8"
fi
auth=(-t ios --api-key "$key_id" --api-issuer "$issuer")
xcrun altool --validate-app "$tmp/Talos.ipa" "${auth[@]}"
xcrun altool --upload-package "$tmp/Talos.ipa" "${auth[@]}"
