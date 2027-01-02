#!/usr/bin/env bash
set -euo pipefail
case "${1:-}" in
  "") launchPhone=1 ;;
  --no-launch) launchPhone=0 ;;
  *) echo "Usage: bash talos/run-dev-ios.sh [--no-launch]" >&2; exit 2 ;;
esac
source "$(dirname "$0")/dev-snapshot.sh" ios
unset T3CODE_IOS_PERSONAL_TEAM TALOS_IOS_OTA
export EXPO_NO_GIT_STATUS=1 EXPO_NO_TELEMETRY=1 APP_VARIANT=development
device=${TALOS_IOS_DEVICE:-}
if [[ -z "$device" ]]; then
  device=$(xcrun devicectl list devices --json-output /dev/stdout |
    jq -er '[.result.devices[].properties | select(.hardware.reality == "physical" and
      .hardware.deviceType == "iPhone" and .connection.pairingState == "paired") | .hardware.udid]
      | if length == 1 then first else error("Connect one paired iPhone or set TALOS_IOS_DEVICE to its UDID") end')
fi
[[ "$device" =~ ^[a-fA-F0-9-]+$ ]] || { echo "Expected an iPhone UDID"; exit 1; }
if [[ -z ${TALOS_APPLE_TEAM_ID:-} ]]; then
  TALOS_APPLE_TEAM_ID=$(security find-certificate -c "Apple Development:" -p |
    openssl x509 -noout -subject -nameopt multiline | awk '/organizationalUnitName/ { print $NF }')
fi
[[ "$TALOS_APPLE_TEAM_ID" =~ ^[A-Z0-9]{10}$ ]] || { echo "Set TALOS_APPLE_TEAM_ID"; exit 1; }
export TALOS_APPLE_TEAM_ID
desktop="$root/.talos/dev"
if [[ ! -f "$desktop/run.lock" ]] || ! kill -0 "$(cat "$desktop/run.lock")" 2>/dev/null; then
  echo "Starting this checkout's Talos Dev environment"
  TALOS_DEV_BACKGROUND=1 bash "$root/talos/run-dev.sh" >"$dev/desktop.log" 2>&1 &
  iosDesktopPid=$!
fi
CI=true pnpm_config_strict_peer_dependencies=false pnpm --filter @t3tools/monorepo \
  --filter "@t3tools/mobile..." install --frozen-lockfile
node talos/prepare.cjs --mobile
cd apps/mobile
export NODE_ENV=development
# Match the TestFlight SDK 27.0 workaround and allow for cold autolinking.
if [[ "$(xcrun --sdk iphoneos --show-sdk-version)" == 27.0* ]]; then
  for file in ../../node_modules/.pnpm/expo-dev-launcher@58.0.21_*/node_modules/expo-dev-launcher/ios/SwiftUI/Navigation/DevLauncherToolbar.swift; do
    [[ -f "$file" ]] || continue
    sed -i '' 's/^#if os(iOS) && compiler(>=6.4)$/#if false/' "$file"
  done
fi
for scanner in ../../node_modules/.pnpm/expo-modules-autolinking@58.1.0_*/node_modules/expo-modules-autolinking/build/platforms/apple/moduleScanner.js; do
  [[ -f "$scanner" ]] || continue
  sed -i '' 's/timeout: 5000/timeout: 120000/' "$scanner"
done
node_modules/.bin/expo-updates fingerprint:generate --platform ios --workflow managed > "$dev/runtime.json"
fingerprint=$(jq -er '.hash | select(test("^[a-f0-9]{40}$"))' "$dev/runtime.json")
record="$HOME/Library/Caches/TalosDevIOS/$device"
installed() {
  xcrun devicectl device info apps --device "$device" --bundle-id com.rjschie.talos.dev \
    --json-output /dev/stdout | jq -r '.result.apps[0].url // empty'
}
url=$(installed)
key="$TALOS_APPLE_TEAM_ID $fingerprint"
if [[ -z "$url" || ! -f "$record" || $(cat "$record") != "$key $url" ]]; then
  echo "Building Talos Dev for $device"
  node_modules/.bin/expo prebuild --clean --platform ios --no-install
  (cd ios && pod install)
  swiftpm=ios/TalosDev.xcworkspace/xcshareddata/swiftpm
  mkdir -p "$swiftpm"
  cp ../../talos/xcloud/Package.resolved "$swiftpm/"
  ruby -rxcodeproj -e '
    project = Xcodeproj::Project.open("ios/TalosDev.xcodeproj")
    project.targets.each do |target|
      target.build_configurations.each do |config|
        config.build_settings["DEVELOPMENT_TEAM"] = ENV.fetch("TALOS_APPLE_TEAM_ID")
      end
    end
    project.save
  '
  builder=xcodebuild
  cd "$root"
  if [[ $(git config --local --bool --get agent.safeBuilds) == true ]]; then
    builder="$HOME/.local/bin/safe-xcodebuild"
  fi
  echo "Xcode log: $dev/build.log"
  "$builder" -workspace "$build/apps/mobile/ios/TalosDev.xcworkspace" -scheme TalosDev \
    -configuration Debug -destination "id=$device" -derivedDataPath "$dev/DD" \
    -allowProvisioningUpdates -allowProvisioningDeviceRegistration build > "$dev/build.log" 2>&1 ||
    { tail -30 "$dev/build.log"; exit 1; }
  xcrun devicectl device install app --device "$device" "$dev/DD/Build/Products/Debug-iphoneos/TalosDev.app"
  mkdir -p "$(dirname "$record")"
  echo "$key $(installed)" > "$record"
else
  echo "Reusing Talos Dev on $device"
fi

cd "$build"
node talos/watch-dev.cjs "$root" ios &
watcher=$!
cd apps/mobile
host=${REACT_NATIVE_PACKAGER_HOSTNAME:-$(ipconfig getifaddr "$(route -n get default | awk '/interface:/ {print $2}')")}
port=$(node -e 'const s = require("node:net").createServer(); s.listen(0, () => { console.log(s.address().port); s.close(); })')
# Let Expo use the request host for bundle URLs on both Wi-Fi and Tailscale.
unset REACT_NATIVE_PACKAGER_HOSTNAME
bash "$root/talos/pair-dev-ios.sh" "$device" "$host"
EXPO_PUBLIC_TALOS_DEV_ENVIRONMENT_ID=$(cat "$desktop/profile/userdata/environment-id")
export EXPO_PUBLIC_TALOS_DEV_ENVIRONMENT_ID
echo "Talos Dev Metro: http://$host:$port"
tailnet=$(tailscale ip -4 2>/dev/null | head -1 || true)
if [[ -n $tailnet && $tailnet != "$host" ]]; then echo "Metro over Tailscale: http://$tailnet:$port"; fi
node_modules/.bin/expo start --dev-client --scheme talos-dev --lan --port "$port" &
metro=$!
for ((i=0; i<90; i++)); do
  kill -0 "$metro" "$watcher"
  if curl -fs --max-time 2 "http://127.0.0.1:$port/status" | grep -q packager-status:running; then
    if [[ $launchPhone == 0 ]]; then
      echo "Metro ready for manual launch"
      wait "$metro"
      exit
    fi
    for ((attempt=0; attempt<100; attempt++)); do
      kill -0 "$metro" "$watcher"
      if xcrun devicectl device info lockState --timeout 5 --device "$device" --json-output /dev/stdout 2>/dev/null |
        jq -e '.result.passcodeRequired == false' >/dev/null; then
        if xcrun devicectl device process launch --device "$device" --terminate-existing \
          --payload-url "talos-dev://expo-development-client/?url=http%3A%2F%2F$host%3A$port" com.rjschie.talos.dev; then
          break
        fi
      fi
      if ((attempt == 0)); then echo "Connect and unlock your iPhone to launch Talos Dev."; fi
      sleep 3
    done
    if ((attempt == 100)); then echo "Open Talos Dev and connect to http://$host:$port"; fi
    wait "$metro"
    exit
  fi
  sleep 1
done
echo "Metro failed to start" >&2
exit 1
