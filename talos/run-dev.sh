#!/usr/bin/env bash
set -euo pipefail
case "${1:-}" in
  "") mode=dev:desktop ;;
  --web) mode=dev ;;
  *) echo "Usage: bash talos/run-dev.sh [--web]" >&2; exit 2 ;;
esac
source "$(dirname "$0")/dev-snapshot.sh" dev
key=$(printf '%s' "$root" | shasum -a 256 | cut -c1-16)
export PATH="$HOME/.cargo/bin:$PATH"
export RUSTUP_TOOLCHAIN=1.95.0
export T3CODE_DESKTOP_KEEP_OTHER_DEV_APPS=1
unset T3CODE_DESKTOP_DEV_REMOTE_T3_SERVER_ENTRY_PATH T3CODE_DESKTOP_HTTPS_ENDPOINTS
unset T3CODE_HOME T3CODE_PORT T3CODE_PORT_OFFSET T3CODE_DESKTOP_HOST_SCOPE T3CODE_THREAD_ID \
  TALOS_PORT TALOS_CLI_PATH T3CODE_CLI_PATH VITE_DEV_SERVER_URL ELECTRON_RUN_AS_NODE
settingsSource="${TALOS_HOME:-$HOME/.talos}/userdata"
export TALOS_HOME="$dev/profile"
export T3CODE_DESKTOP_USER_DATA_DIR="$TALOS_HOME/electron"
export T3CODE_DEV_INSTANCE="talos-$key" T3CODE_DEV_SEED=0
[[ ! -L "$TALOS_HOME" ]] || exit 1
mkdir -p "$TALOS_HOME/userdata"
touch "$TALOS_HOME/userdata/cli-command-first-launch"
echo "Talos Dev profile: $TALOS_HOME"
CI=true pnpm_config_strict_peer_dependencies=false pnpm install --frozen-lockfile
TALOS_SETTINGS_SOURCE="$settingsSource" node talos/prepare.cjs "$@"
node -e 'require("./talos/preferences.cjs").seedDevSettings(...process.argv.slice(1))' \
  "$settingsSource" "$TALOS_HOME/userdata"
if [[ ! -e "$TALOS_HOME/userdata/statev2.sqlite" && ! -e "$TALOS_HOME/userdata/state.sqlite" ]]; then
  cp talos/seed-dev.ts.template apps/server/scripts/seed-dev.ts
  node apps/server/scripts/seed-dev.ts --log-level warn
fi
node talos/watch-dev.cjs "$root" &
watcher=$!
node scripts/dev-runner.ts "$mode" --home-dir "$TALOS_HOME" --no-seed
