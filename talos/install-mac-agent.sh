#!/bin/bash
set -euo pipefail
umask 077
label=com.rjschie.talos.builder
dir="$HOME/Library/Application Support/TalosBuilder"
plist="$HOME/Library/LaunchAgents/$label.plist"
domain="gui/$(id -u)"
[[ $# == 0 || ( $# == 1 && $1 == --check ) ]] || { echo "Usage: bash talos/install-mac-agent.sh [--check]" >&2; exit 2; }
export PATH="$dir/node/bin:$HOME/.cargo/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
fail() { echo "$*" >&2; exit 1; }
[[ $(uname -sm) == "Darwin arm64" ]] || fail "Use an Apple Silicon Mac."
[[ -x "$dir/node/bin/node" ]] || fail "Install the pinned Node distribution in $dir/node."
[[ $(node -p 'process.versions.node') == "$(node -p 'require("./package.json").engines.node')" ]] || fail "Wrong builder Node version."
[[ pnpm@$(pnpm --version) == "$(node -p 'require("./package.json").packageManager')" ]] || fail "Wrong builder pnpm version."
for tool in git jq gh rustup sha256sum; do
  command -v "$tool" >/dev/null || fail "Missing $tool on the builder PATH."
done
xcrun --find notarytool >/dev/null
rustup run 1.95.0 rustc -V
gh auth status -h github.com >/dev/null
[[ -s "$dir/signing.json" ]] || fail "Missing $dir/signing.json."
key_id=$(jq -er '.id | select(test("^[A-Z0-9]{10}$"))' "$dir/signing.json")
jq -e '.issuer | strings | length > 0' "$dir/signing.json" >/dev/null
security find-generic-password -s talos-notary -a "$key_id" >/dev/null || fail "Missing talos-notary Keychain item."
[[ $(security find-identity -v -p codesigning | grep -c '"Developer ID Application:') == 1 ]] || fail "Expected one Developer ID Application identity."
if [[ ${1:-} == --check ]]; then
  echo "Builder prerequisites found. No agent installed or started."
  exit 0
fi
if [[ ! -d "$dir/main.git" ]]; then
  git clone --bare --local --single-branch --branch main --no-tags . "$dir/main.git"
  git -C "$dir/main.git" remote remove origin
fi
mkdir -p "$HOME/Library/LaunchAgents" "$dir/talos"
if launchctl print "$domain/$label" >/dev/null 2>&1; then
  echo "Already installed. Boot out $domain/$label before reinstalling." >&2
  exit 1
fi
install -m 700 talos/{mac-agent,latest-tag,release-mac}.sh "$dir/talos/"
plutil -create xml1 "$plist"
plutil -insert Label -string "$label" "$plist"
plutil -insert ProgramArguments -array "$plist"
plutil -insert ProgramArguments.0 -string /bin/bash "$plist"
plutil -insert ProgramArguments.1 -string "$dir/talos/mac-agent.sh" "$plist"
plutil -insert EnvironmentVariables -dictionary "$plist"
plutil -insert EnvironmentVariables.GIT_CONFIG_GLOBAL -string /dev/null "$plist"
plutil -insert RunAtLoad -bool true "$plist"
plutil -insert StartInterval -integer 900 "$plist"
plutil -insert StandardOutPath -string "$dir/agent.log" "$plist"
plutil -insert StandardErrorPath -string "$dir/agent.log" "$plist"
plutil -lint "$plist"
launchctl bootstrap "$domain" "$plist"
