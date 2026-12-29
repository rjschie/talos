#!/bin/bash
set -euo pipefail
umask 077
[[ ${CI_WORKFLOW:-} == TalosMacPrototype && ${CI_XCODEBUILD_ACTION:-} =~ ^(build|archive)$ ]] || exit 0
[[ ${CI_XCODEBUILD_EXIT_CODE:?} == 0 && $(uname -m) == arm64 ]]
[[ ${CI_BRANCH:-} == talos/xcloud-prototype && -z ${CI_PULL_REQUEST_NUMBER:-} ]]
cd "${CI_PRIMARY_REPOSITORY_PATH:?}"
[[ $(git rev-parse HEAD) == "${CI_COMMIT:?}" ]]

cert=${TALOS_P12_BASE64:?}
password=${TALOS_P12_PASSWORD:?}
token=${GITHUB_RELEASE_TOKEN:-${TALOS_DRAFT_TOKEN:-}}
key=${TALOS_NOTARY_BASE64:-}
unset TALOS_P12_BASE64 TALOS_P12_PASSWORD GITHUB_RELEASE_TOKEN TALOS_DRAFT_TOKEN TALOS_NOTARY_BASE64
if [[ -n $token ]]; then
  : "${key:?Upload requires notarization}"
fi

work=$(mktemp -d)
chain="$work/signing.keychain-db"
cleanup() {
  security delete-keychain "$chain" 2>/dev/null || true
  rm -rf "$work"
}
trap cleanup EXIT
git clone -q --local --no-checkout . "$work/src"
cd "$work/src"
git sparse-checkout set --no-cone '/*' '!/.repos/'
git checkout -q --detach "$CI_COMMIT"
git remote remove origin
export RUNNER_TEMP="$work" VERSION=0.0.0 RUSTUP_TOOLCHAIN=1.95.0
export PATH="$work/node/bin:$HOME/.cargo/bin:/opt/homebrew/bin:$PATH"
brew install rustup jq gh
export PATH="$(brew --prefix rustup)/bin:$PATH"
rustup toolchain install "$RUSTUP_TOOLCHAIN" --profile minimal
mkdir "$work/node"
archive=node-v26.15.1-darwin-arm64.tar.gz
curl -fsSL "https://nodejs.org/dist/v26.15.1/$archive" -o "$work/$archive"
echo "61736b6519adcc3142aba5a7cffe0763cd750f96b58a27ea4c95f109d9fe6515  $work/$archive" | shasum -a 256 -c -
tar -xzf "$work/$archive" -C "$work/node" --strip-components=1
npm install --prefix "$work/node" -g "$(node -p 'require("./package.json").packageManager')"

source talos/package-mac.sh
if [[ -n $token ]]; then
  GH_TOKEN="$token" bash talos/xcloud-prototype/fetch-bundle.sh &
  bundle_pid=$!
  prepare_mac --shared
else
  prepare_mac
fi
pass=$(openssl rand -hex 24)
security create-keychain -p "$pass" "$chain"
security set-keychain-settings -lut 3600 "$chain"
security unlock-keychain -p "$pass" "$chain"
# The isolated keychain needs the issuer of the Developer ID signing certificate.
issuer="$work/DeveloperIDG2CA.cer"
curl -fsSL https://www.apple.com/certificateauthority/DeveloperIDG2CA.cer -o "$issuer"
echo "f16cd3c54c7f83cea4bf1a3e6a0819c8aaa8e4a1528fd144715f350643d2df3a  $issuer" | shasum -a 256 -c -
security import "$issuer" -k "$chain"
printf %s "$cert" | base64 -D > "$work/cert.p12"
security import "$work/cert.p12" -k "$chain" -P "$password" -T /usr/bin/codesign
rm "$work/cert.p12"
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$pass" "$chain" >/dev/null
security list-keychains -d user -s "$chain"
unset cert password pass

if [[ -n $key ]]; then
  : "${APPLE_API_KEY_ID:?}" "${APPLE_API_ISSUER:?}"
  export APPLE_API_KEY="$work/AuthKey_$APPLE_API_KEY_ID.p8"
  printf %s "$key" | base64 -D > "$APPLE_API_KEY"
  unset key
fi
package_mac
if [[ -n ${APPLE_API_KEY:-} ]]; then
  notarize_mac
fi
if [[ -n $token ]]; then
  GH_TOKEN="$token" bash talos/xcloud-prototype/assets.sh --upload
else
  bash talos/xcloud-prototype/assets.sh
fi
