#!/bin/bash
set -euo pipefail

prepare_mac() {
  export RUNNER_OS=macOS GITHUB_REPOSITORY=rjschie/talos
  export PATH="$PWD/node_modules/.bin:$PATH"
  export CI=true pnpm_config_strict_peer_dependencies=false
  [[ $(node -p 'process.versions.node') == "$(node -p 'require("./package.json").engines.node')" ]] || { echo "Wrong Node version" >&2; exit 1; }
  build_monitor &
  local monitor_pid=$!
  if [[ ${1:-} == --shared ]]; then
    pnpm install --frozen-lockfile --filter=@t3tools/monorepo --filter=@t3tools/desktop... --filter=t3... --filter=@t3tools/scripts...
    wait "$bundle_pid"
    bash talos/restore-bundle.sh
  else
    pnpm install --frozen-lockfile --filter=@t3tools/monorepo --filter=@t3tools/desktop... --filter=t3... --filter=@t3tools/scripts... --filter=@t3tools/web...
    node talos/prepare.cjs --desktop
    node .github/scripts/set-release-version.cjs "$VERSION"
    vp run build:desktop:bundle
    node scripts/apply-web-brand-assets.ts production apps/server/dist/client
  fi
  node apps/server/scripts/cli.ts build-exe
  wait "$monitor_pid"
  export T3CODE_DESKTOP_REUSE_RESOURCE_MONITOR=true
}

build_monitor() {
  target=aarch64-apple-darwin
  cargo build --locked --release --manifest-path native/resource-monitor/Cargo.toml --target "$target"
  mkdir -p monitor/darwin-arm64
  cp "native/resource-monitor/target/$target/release/t3-resource-monitor" monitor/darwin-arm64/
}

package_mac() {
  export T3CODE_CLI_MAC_SIGN_IDENTITY
  T3CODE_CLI_MAC_SIGN_IDENTITY=$(security find-identity -v -p codesigning | awk '/"Developer ID Application:/{print $2}')
  [[ "$T3CODE_CLI_MAC_SIGN_IDENTITY" =~ ^[A-F0-9]{40}$ ]] || { echo "Expected one Developer ID Application identity" >&2; exit 1; }
  local submission="$RUNNER_TEMP/cli-notary-id"
  node scripts/build-cli-archive.ts --notary-submission-file "$submission" --platform mac --arch arm64 --version "$VERSION" --resource-monitor-dir monitor
  vp run dist:desktop:artifact --platform mac --arch arm64 --target dmg --build-version "$VERSION" --skip-build --signed --verbose
  if [[ -n ${APPLE_API_KEY:-} ]]; then
    test -s "$submission"
    node scripts/build-cli-archive.ts await-notarization --submission-file "$submission"
  fi
  node scripts/smoke-cli-archive.ts --archive release-cli/* --expect-version "$VERSION"
  codesign --verify --strict release/*.dmg
}

notarize_mac() {
  xcrun notarytool submit release/*.dmg --key "$APPLE_API_KEY" --key-id "$APPLE_API_KEY_ID" --issuer "$APPLE_API_ISSUER" --wait --output-format json | jq -e '.status=="Accepted"'
  rm -f "$APPLE_API_KEY"
  xcrun stapler staple release/*.dmg
  xcrun stapler validate release/*.dmg
  codesign --verify --strict release/*.dmg
  node talos/refresh-mac-feed.mjs
  spctl -a -t open --context context:primary-signature -vv release/*.dmg
  bash talos/smoke-desktop.sh
}
