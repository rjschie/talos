#!/usr/bin/env bash
set -euo pipefail
umask 077
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR
cd "$(dirname "$0")/.."
root=$(pwd -P)
key=$(printf '%s' "$root" | shasum -a 256 | cut -c1-16)
cache="$HOME/Library/Caches/TalosDev/$key"
export PATH="$HOME/Library/Application Support/TalosBuilder/node/bin:$HOME/.cargo/bin:$HOME/.local/bin:$PATH"
export RUSTUP_TOOLCHAIN=1.95.0
export T3CODE_DESKTOP_KEEP_OTHER_DEV_APPS=1
unset T3CODE_DESKTOP_DEV_REMOTE_T3_SERVER_ENTRY_PATH T3CODE_DESKTOP_HTTPS_ENDPOINTS
unset T3CODE_HOME T3CODE_PORT T3CODE_PORT_OFFSET T3CODE_DESKTOP_HOST_SCOPE T3CODE_THREAD_ID \
  TALOS_PORT TALOS_CLI_PATH T3CODE_CLI_PATH VITE_DEV_SERVER_URL ELECTRON_RUN_AS_NODE
export TALOS_HOME="$HOME/Library/Application Support/TalosDev/$key"
export T3CODE_DESKTOP_USER_DATA_DIR="$TALOS_HOME/electron"
export T3CODE_DEV_INSTANCE="talos-$key" T3CODE_DEV_SEED=0
mkdir -p "$cache" "$TALOS_HOME/userdata"
if ! shlock -p "$$" -f "$cache/run.lock"; then
  echo "Talos Dev is already running for $root" >&2
  exit 1
fi
trap 'rm -f "$cache/run.lock"' EXIT
touch "$TALOS_HOME/userdata/cli-command-first-launch"
echo "Talos Dev profile: $TALOS_HOME"
build="$cache/source"
if [[ -d "$build" ]]; then
  [[ -f "$build/.git/talos-dev" && ! -L "$build" && ! -L "$build/.git" ]] || exit 1
  git -C "$build" read-tree --empty
  git -C "$build" clean -fdx -e node_modules/ -e target/ -q
else
  git init -q "$build"
  touch "$build/.git/talos-dev"
fi
# Use the working files, including new source files, without touching the worktree index.
git ls-files -co --exclude-standard -z -- . ':!.repos' |
  git --git-dir="$build/.git" --work-tree="$root" update-index --add --remove -z --stdin
cd "$build"
git checkout-index -af
git -c user.name=Talos -c user.email=dev@localhost -c commit.gpgSign=false \
  -c core.hooksPath=/dev/null commit -qm snapshot --allow-empty
export PATH="$build/node_modules/.bin:$PATH"
CI=true pnpm_config_strict_peer_dependencies=false pnpm install --frozen-lockfile
node talos/prepare.cjs
if [[ ! -e "$TALOS_HOME/userdata/statev2.sqlite" && ! -e "$TALOS_HOME/userdata/state.sqlite" ]]; then
  cp talos/seed-dev.ts.template apps/server/scripts/seed-dev.ts
  node apps/server/scripts/seed-dev.ts --log-level warn
fi
node talos/watch-dev.cjs "$root" &
watcher=$!
trap 'kill "$watcher" 2>/dev/null || true; rm -f "$cache/run.lock"' EXIT
node scripts/dev-runner.ts dev:desktop --no-seed
