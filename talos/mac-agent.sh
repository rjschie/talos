#!/bin/bash
set -euo pipefail
umask 077
dir="$HOME/Library/Application Support/TalosBuilder"
export PATH="$dir/node/bin:$HOME/.cargo/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export GIT_TERMINAL_PROMPT=0 GH_PROMPT_DISABLED=1
cd "$dir"
latest=$(bash talos/latest-tag.sh)
[[ -n "$latest" && "$latest" != "$(cat completed 2>/dev/null || true)" ]] || exit 0
read -r tag commit <<< "$latest"
cd main.git
git fetch --no-tags https://github.com/rjschie/talos.git refs/heads/main:refs/heads/main
git rev-list --first-parent main | grep -Fx "$commit" >/dev/null
echo "$(date -u) Building $tag at $commit"
bash "$dir/talos/release-mac.sh" "${tag#v}" "$commit"
echo "$latest" > "$dir/completed"
