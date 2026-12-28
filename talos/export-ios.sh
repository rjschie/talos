#!/bin/bash
set -euo pipefail
out=$1
version=$2
build=$3
options="$out/ExportOptions.plist"
plutil -create xml1 "$options"
plutil -insert method -string app-store-connect "$options"
plutil -insert destination -string export "$options"
plutil -insert signingStyle -string automatic "$options"
plutil -insert teamID -string "$TALOS_APPLE_TEAM_ID" "$options"
plutil -insert manageAppVersionAndBuildNumber -bool false "$options"
plutil -insert testFlightInternalTestingOnly -bool true "$options"
xcodebuild -exportArchive -archivePath "$out/Talos.xcarchive" -exportPath "$out/export" \
  -exportOptionsPlist "$options" -allowProvisioningUpdates
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
ditto -x -k "$out/export/Talos.ipa" "$tmp"
app="$tmp/Payload/Talos.app"
read_plist() { plutil -extract "$1" raw "$2"; }
[[ "$(read_plist EXUpdatesEnabled "$app/Expo.plist")" == false ]]
for target in "$app" "$app"/PlugIns/*.appex; do
  plist="$target/Info.plist"
  [[ "$(read_plist CFBundleVersion "$plist")" == "$build" ]]
  [[ "$(read_plist CFBundleShortVersionString "$plist")" == "$version" ]]
  id=$(read_plist CFBundleIdentifier "$plist")
  codesign --verify --strict "$target"
  codesign -d --xml --entitlements - "$target" > "$tmp/entitlements.plist"
  [[ "$(read_plist application-identifier "$tmp/entitlements.plist")" == "$TALOS_APPLE_TEAM_ID.$id" ]]
  /usr/libexec/PlistBuddy -c 'Print :com.apple.security.application-groups:0' "$tmp/entitlements.plist" | grep -Fx group.com.rjschie.talos
  if [[ "$target" == "$app" ]]; then
    [[ "$(read_plist aps-environment "$tmp/entitlements.plist")" == production ]]
  fi
  echo "$id" >> "$tmp/ids"
done
printf '%s\n' com.rjschie.talos{,.sharing,.widgets} > "$tmp/expected"
LC_ALL=C sort "$tmp/ids" | diff -u "$tmp/expected" -
echo "Verified $out/export/Talos.ipa"
