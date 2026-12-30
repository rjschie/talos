#!/bin/bash
set -euo pipefail
: "${TALOS_APPLE_TEAM_ID:?Set your Apple Developer team ID}"
export T3CODE_MOBILE_VERSION=${1:?Supply a version like 0.1.0}
build=${2:?Supply an increasing build number}
[[ "$T3CODE_MOBILE_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$build" =~ ^[1-9][0-9]*$ ]] || { echo "Invalid iOS version or build number" >&2; exit 1; }
[[ "$TALOS_APPLE_TEAM_ID" =~ ^[A-Z0-9]{10}$ ]] || { echo "Invalid Apple team ID" >&2; exit 1; }
umask 077
store="$HOME/Library/Application Support/TalosBuilder/ios"
mkdir -p "$store"
[[ ! -L "$store" ]] || { echo "Expected a local iOS build directory" >&2; exit 1; }
saved="$store/build$build"
[[ ! -e "$saved" && ! -L "$saved" ]] || { echo "Build $build already exists" >&2; exit 1; }
check_number() {
  local previous number
  for previous in "$store"/build*; do
    [[ -d "$previous" && ! -L "$previous" && -d "$previous/Talos.xcarchive" ]] || continue
    number=${previous##*/build}
    [[ "$number" =~ ^[1-9][0-9]*$ ]] || continue
    (( number < build )) || { echo "Choose a build number above $number" >&2; exit 1; }
  done
}
check_number
if [[ -n ${CI_DERIVED_DATA_PATH:-} && ${CI_WORKFLOW:-} == TalosIOSRelease ]]; then
  # Source paths affect compiler cache keys. Each cloud build has its own Mac.
  out="$HOME/Library/Caches/Talos-iOS-cloud"
  mkdir "$out"
else
  out=$(mktemp -d "$HOME/Library/Caches/Talos-iOS.XXXXXXXX")
fi
trap 'rm -rf "$out"' EXIT
git clone --local --no-checkout . "$out/src"
cd "$out/src"
git sparse-checkout set --no-cone '/*' '!/.repos/'
git checkout --detach HEAD
git remote remove origin
export CI=true pnpm_config_strict_peer_dependencies=false
export PATH="$PWD/node_modules/.bin:$PATH"
pnpm --filter @t3tools/monorepo --filter "@t3tools/mobile..." install --frozen-lockfile
node talos/prepare.cjs --mobile
cd apps/mobile
unset T3CODE_IOS_PERSONAL_TEAM
export TALOS_IOS_OTA=1 APP_VARIANT=production NODE_ENV=production EXPO_NO_GIT_STATUS=1 EXPO_NO_TELEMETRY=1
# Expo 58.0.21 checks the Swift compiler but the toolbar API needs SDK 27.1.
if [[ "$(xcrun --sdk iphoneos --show-sdk-version)" == 27.0* ]]; then
  for file in ../../node_modules/.pnpm/expo-dev-launcher@58.0.21_*/node_modules/expo-dev-launcher/ios/SwiftUI/Navigation/DevLauncherToolbar.swift; do
    [[ -f "$file" ]] || continue
    sed -i '' 's/^#if os(iOS) && compiler(>=6.4)$/#if false/' "$file"
  done
fi
node_modules/.bin/expo-updates fingerprint:generate --platform ios --workflow managed > "$out/runtime.json"
runtime=$(jq -er '.hash | select(test("^[a-f0-9]{40}$"))' "$out/runtime.json")
export EXPO_UPDATES_FINGERPRINT_OVERRIDE="$runtime"
echo "Managed iOS fingerprint $runtime"
# The default five seconds expired during build 6. Replace only the disposable copy.
for scanner in ../../node_modules/.pnpm/expo-modules-autolinking@58.1.0_*/node_modules/expo-modules-autolinking/build/platforms/apple/moduleScanner.js; do
  [[ -f "$scanner" ]] || continue
  sed -i '' 's/timeout: 5000/timeout: 120000/' "$scanner"
done
node_modules/.bin/expo prebuild --clean --platform ios --no-install
(cd ios && pod install)
# Xcode Cloud disables automatic resolution, and Expo recreates the workspace.
swiftpm=ios/Talos.xcworkspace/xcshareddata/swiftpm
mkdir -p "$swiftpm"
cp ../../talos/xcloud/Package.resolved "$swiftpm/"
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
archive_flags=(-allowProvisioningUpdates)
if [[ -n ${TALOS_ASC_KEY_PATH:-} ]]; then
  archive_flags=(CODE_SIGNING_ALLOWED=NO)
fi
# Keep disposable archive products separate from Xcode Cloud's compiler cache.
if [[ -n ${CI_DERIVED_DATA_PATH:-} ]]; then
  archive_flags+=(COMPILATION_CACHE_ENABLE_CACHING=YES
    "COMPILATION_CACHE_CAS_PATH=$CI_DERIVED_DATA_PATH/CompilationCache.noindex")
fi
xcodebuild -showBuildTimingSummary -workspace ios/Talos.xcworkspace -scheme Talos -configuration Release \
  -destination 'generic/platform=iOS' -derivedDataPath "$out/derived" \
  -archivePath "$out/Talos.xcarchive" "${archive_flags[@]}" \
  EXPO_UPDATES_FINGERPRINT_OVERRIDE="$runtime" CODE_SIGN_STYLE=Automatic \
  CURRENT_PROJECT_VERSION="$build" MARKETING_VERSION="$T3CODE_MOBILE_VERSION" archive
if [[ -n ${TALOS_ASC_KEY_PATH:-} ]]; then
  bash ../../talos/xcloud/archive-entitlements.sh "$out"
fi
bash ../../talos/export-ios.sh "$out" "$T3CODE_MOBILE_VERSION" "$build"

cd "$store"
mkdir "$out/verified"
mv "$out/runtime.json" "$out/Talos.xcarchive" "$out/export" "$out/ExportOptions.plist" "$out/verified/"
check_number
mv "$out/verified" "$saved"
echo "Build directory: $saved"

[[ ${TALOS_KEEP_PREVIOUS_IOS:-0} != 1 ]] || exit 0
# Only prune earlier Talos exports after the replacement passed verification.
for previous in "$store"/build*; do
  [[ -d "$previous" && ! -L "$previous" ]] || continue
  number=${previous##*/build}
  [[ "$number" =~ ^[1-9][0-9]*$ ]] && (( number < build )) || continue
  archive="$previous/Talos.xcarchive"
  [[ -d "$archive" && ! -L "$archive" && ! -L "$previous/export" ]] || continue
  [[ $(plutil -extract ApplicationProperties.CFBundleIdentifier raw "$archive/Info.plist") == com.rjschie.talos ]] || continue
  [[ $(plutil -extract ApplicationProperties.CFBundleVersion raw "$archive/Info.plist") == "$number" ]] || continue
  rm -rf "$archive" "$previous/export"
done
