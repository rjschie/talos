#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
revision=$(git rev-parse HEAD)
cache="$HOME/Library/Caches/TalosDesktop"
build="$cache/$revision"
mkdir -p "$cache"
if ! shlock -p "$$" -f "$cache/run.lock"; then
  echo "Run Talos is already active. Quit that copy first." >&2
  exit 1
fi
trap 'rm -f "$cache/run.lock"' EXIT

unset VITE_DEV_SERVER_URL T3CODE_DESKTOP_USER_DATA_DIR T3CODE_CLI_PATH T3CODE_DESKTOP_HOST_SCOPE T3CODE_THREAD_ID ELECTRON_RUN_AS_NODE
export TALOS_HOME="${TALOS_HOME:-$HOME/.talos}"
export PATH="$HOME/.local/bin:$PATH:/opt/homebrew/bin:/usr/local/bin"
PATH=$(MISE_ACTIVATE_AGGRESSIVE=1 mise exec -- printenv PATH)
if [[ -n "$(git status --porcelain)" ]]; then
  echo "Run Talos uses committed files only. Local edits are excluded."
fi
if [[ ! -s "$build/apps/desktop/dist-electron/main.cjs" || ! -f "$build/.ready" ]]; then
  echo "Building Talos at $revision"
  if [[ -e "$build" ]]; then
    [[ -f "$build/.talos-build" ]] || exit 1
    rm -rf "$build"
  fi
  git clone --shared --no-checkout . "$build"
  cd "$build"
  git sparse-checkout set --no-cone '/*' '!/.repos/'
  git checkout --detach "$revision"
  git remote remove origin
  touch .talos-build
  export PATH="$PWD/node_modules/.bin:$PATH"
  CI=true pnpm_config_strict_peer_dependencies=false pnpm install --frozen-lockfile
  node talos/prepare.cjs
  vp run build:desktop
  touch .ready
fi
cd "$build"
echo "Starting Talos at $revision"
node_modules/.bin/vp run start:desktop
