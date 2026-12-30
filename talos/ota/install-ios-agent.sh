#!/bin/bash
set -euo pipefail
umask 077
label=com.rjschie.talos.ios
dir="$HOME/Library/Application Support/TalosBuilder/ios"
plist="$HOME/Library/LaunchAgents/$label.plist"
domain="gui/$(id -u)"
bash talos/ota/ios-agent.sh --check
if launchctl print "$domain/$label" >/dev/null 2>&1; then
  echo "Already installed. Boot out $domain/$label before reinstalling." >&2
  exit 1
fi
mkdir -p "$HOME/Library/LaunchAgents" "$dir"
install -m 700 talos/ota/{ios-agent.sh,testflight.mjs} "$dir/"
plutil -create xml1 "$plist"
plutil -insert Label -string "$label" "$plist"
plutil -insert ProgramArguments -array "$plist"
plutil -insert ProgramArguments.0 -string /bin/bash "$plist"
plutil -insert ProgramArguments.1 -string "$dir/ios-agent.sh" "$plist"
plutil -insert RunAtLoad -bool true "$plist"
plutil -insert StartInterval -integer 900 "$plist"
plutil -insert StandardOutPath -string "$dir/agent.log" "$plist"
plutil -insert StandardErrorPath -string "$dir/agent.log" "$plist"
plutil -lint "$plist"
launchctl bootstrap "$domain" "$plist"
