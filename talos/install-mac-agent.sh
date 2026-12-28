#!/bin/bash
set -euo pipefail
umask 077
label=com.rjschie.talos.builder
dir="$HOME/Library/Application Support/TalosBuilder"
plist="$HOME/Library/LaunchAgents/$label.plist"
domain="gui/$(id -u)"
[[ $(uname -sm) == "Darwin arm64" && -s "$dir/signing.json" ]]
[[ "$("$dir/node/bin/node" -p 'process.versions.node')" == "$(node -p 'require("./package.json").engines.node')" ]]
rustup run 1.95.0 rustc -V
gh auth status -h github.com >/dev/null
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
