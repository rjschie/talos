#!/bin/bash
set -euo pipefail
: "${VERSION:?}" "${RUNNER_TEMP:?}" "${TALOS_BUILDER:?}"
export RUNNER_OS=macOS GITHUB_REPOSITORY=rjschie/talos
export PATH="$PWD/node_modules/.bin:$PATH"
export CI=true pnpm_config_strict_peer_dependencies=false
[[ $(node -p 'process.versions.node') == "$(node -p 'require("./package.json").engines.node')" ]] || { echo "Wrong Node version" >&2; exit 1; }
pnpm install --frozen-lockfile
node talos/prepare.cjs
node .github/scripts/set-release-version.cjs "$VERSION"
vp run build:desktop:bundle
node scripts/apply-web-brand-assets.ts production apps/server/dist/client
node apps/server/scripts/cli.ts build-exe
target=aarch64-apple-darwin
cargo build --locked --release --manifest-path native/resource-monitor/Cargo.toml --target "$target"
mkdir -p monitor/darwin-arm64
cp "native/resource-monitor/target/$target/release/t3-resource-monitor" monitor/darwin-arm64/

[[ -s "$TALOS_BUILDER/signing.json" ]] || { echo "Missing signing.json" >&2; exit 1; }
export APPLE_API_KEY_ID APPLE_API_ISSUER APPLE_API_KEY T3CODE_CLI_MAC_SIGN_IDENTITY
APPLE_API_KEY_ID=$(jq -er .id "$TALOS_BUILDER/signing.json")
APPLE_API_ISSUER=$(jq -er .issuer "$TALOS_BUILDER/signing.json")
APPLE_API_KEY="$RUNNER_TEMP/AuthKey_$APPLE_API_KEY_ID.p8"
security find-generic-password -s talos-notary -a "$APPLE_API_KEY_ID" -w | base64 -D >"$APPLE_API_KEY"
T3CODE_CLI_MAC_SIGN_IDENTITY=$(security find-identity -v -p codesigning | awk '/"Developer ID Application:/{print $2}')
[[ "$T3CODE_CLI_MAC_SIGN_IDENTITY" =~ ^[A-F0-9]{40}$ ]] || { echo "Expected one Developer ID Application identity" >&2; exit 1; }
node scripts/build-cli-archive.ts --platform mac --arch arm64 --version "$VERSION" --resource-monitor-dir monitor
node scripts/smoke-cli-archive.ts --archive release-cli/* --expect-version "$VERSION"
vp run dist:desktop:artifact --platform mac --arch arm64 --target dmg --build-version "$VERSION" --skip-build --signed
codesign --verify --strict release/*.dmg
xcrun notarytool submit release/*.dmg --key "$APPLE_API_KEY" --key-id "$APPLE_API_KEY_ID" --issuer "$APPLE_API_ISSUER" --wait --output-format json | jq -e '.status=="Accepted"'
rm -f "$APPLE_API_KEY"
xcrun stapler staple release/*.dmg
xcrun stapler validate release/*.dmg
codesign --verify --strict release/*.dmg
node talos/refresh-mac-feed.mjs
spctl -a -t open --context context:primary-signature -vv release/*.dmg
bash talos/smoke-desktop.sh
