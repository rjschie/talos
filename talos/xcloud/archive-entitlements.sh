#!/bin/bash
set -euo pipefail
# The ephemeral runner has no development identity. Preserve target entitlements
# for Xcode's distribution signing during export.
app="$1/Talos.xcarchive/Products/Applications/Talos.app"
for target in "$app"/PlugIns/*.appex "$app"; do
  id=$(plutil -extract CFBundleIdentifier raw "$target/Info.plist")
  case "$id" in
    com.rjschie.talos) name=Talos ;;
    com.rjschie.talos.widgets) name=ExpoWidgetsTarget ;;
    com.rjschie.talos.sharing) name=expo-sharing-extension ;;
    *) exit 1 ;;
  esac
  file="$1/$name.plist"
  plutil -convert xml1 -o "$file" "ios/$name/$name.entitlements"
  sed -i '' "s/\$(AppIdentifierPrefix)/${TALOS_APPLE_TEAM_ID:?}./g" "$file"
  plutil -replace application-identifier -string "$TALOS_APPLE_TEAM_ID.$id" "$file"
  /usr/libexec/PlistBuddy -c "Add :com.apple.developer.team-identifier string $TALOS_APPLE_TEAM_ID" "$file"
  codesign --force --sign - --entitlements "$file" "$target"
done
