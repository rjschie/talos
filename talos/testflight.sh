#!/bin/bash
set -euo pipefail
: "${TALOS_APPLE_TEAM_ID:?Set your Apple Developer team ID}"
export T3CODE_MOBILE_VERSION=${1:?Supply a version like 0.1.0}
build=${2:?Supply an increasing build number}
[[ "$T3CODE_MOBILE_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$build" =~ ^[1-9][0-9]*$ ]] || { echo "Invalid iOS version or build number" >&2; exit 1; }
[[ "$TALOS_APPLE_TEAM_ID" =~ ^[A-Z0-9]{10}$ ]] || { echo "Invalid Apple team ID" >&2; exit 1; }
out=$(mktemp -d "$HOME/Library/Caches/Talos-iOS.XXXXXXXX")
echo "Build directory: $out"
git clone --local --no-checkout . "$out/src"
cd "$out/src"
git sparse-checkout set --no-cone '/*' '!/.repos/'
git checkout --detach HEAD
git remote remove origin
export CI=true pnpm_config_strict_peer_dependencies=false
export PATH="$PWD/node_modules/.bin:$PATH"
pnpm install --frozen-lockfile
node talos/prepare.cjs
cd apps/mobile
unset T3CODE_IOS_PERSONAL_TEAM
export APP_VARIANT=production NODE_ENV=production EXPO_NO_GIT_STATUS=1 EXPO_NO_TELEMETRY=1
# Expo 58.0.21 checks the Swift compiler but the toolbar API needs SDK 27.1.
if [[ "$(xcrun --sdk iphoneos --show-sdk-version)" == 27.0* ]]; then
  for file in ../../node_modules/.pnpm/expo-dev-launcher@58.0.21_*/node_modules/expo-dev-launcher/ios/SwiftUI/Navigation/DevLauncherToolbar.swift; do
    [[ -f "$file" ]] || continue
    sed -i '' 's/^#if os(iOS) && compiler(>=6.4)$/#if false/' "$file"
  done
fi
node_modules/.bin/expo prebuild --clean --platform ios --no-install
(cd ios && pod install)
# Expo leaves the share extension team unset. Xcode needs it on the target to assign the App Group.
ruby -rxcodeproj -e '
  project = Xcodeproj::Project.open("ios/Talos.xcodeproj")
  # Give iOS a new launch snapshot key after replacing the inherited artwork.
  launch = project.files.find { |file| file.path == "Talos/SplashScreen.storyboard" }
  abort "Unexpected Expo launch storyboard" unless launch
  xml = File.read(launch.real_path)
  abort "Missing fullscreen splash image" unless xml.gsub!("SplashScreenLegacy", "TalosGuardian")
  File.rename("ios/Talos/Images.xcassets/SplashScreenLegacy.imageset",
              "ios/Talos/Images.xcassets/TalosGuardian.imageset")
  File.rename(launch.real_path, "ios/Talos/TalosLaunch.storyboard")
  launch.name = "TalosLaunch.storyboard"
  launch.path = "Talos/TalosLaunch.storyboard"
  File.write(launch.real_path, xml)

  project.targets.each do |target|
    target.build_configurations.each do |config|
      config.build_settings["DEVELOPMENT_TEAM"] = ENV.fetch("TALOS_APPLE_TEAM_ID")
    end
  end
  project.save
'
plutil -replace UILaunchStoryboardName -string TalosLaunch ios/Talos/Info.plist
for plist in ios/{Talos,ExpoWidgetsTarget,expo-sharing-extension}/Info.plist; do
  plutil -replace CFBundleVersion -string "$build" "$plist"
done
xcodebuild -workspace ios/Talos.xcworkspace -scheme Talos -configuration Release \
  -destination 'generic/platform=iOS' -derivedDataPath "$out/derived" \
  -archivePath "$out/Talos.xcarchive" -allowProvisioningUpdates \
  CODE_SIGN_STYLE=Automatic \
  CURRENT_PROJECT_VERSION="$build" MARKETING_VERSION="$T3CODE_MOBILE_VERSION" archive
bash ../../talos/export-ios.sh "$out" "$T3CODE_MOBILE_VERSION" "$build"
