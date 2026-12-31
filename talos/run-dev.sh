#!/usr/bin/env bash
set -euo pipefail
prepareOnly=0
case "${1:-}" in
  "") mode=dev:desktop ;;
  --prepare) mode=dev:desktop; prepareOnly=1 ;;
  --web) mode=dev ;;
  *) echo "Usage: bash talos/run-dev.sh [--web]" >&2; exit 2 ;;
esac
source "$(dirname "$0")/dev-snapshot.sh" dev
key=$(printf '%s' "$root" | shasum -a 256 | cut -c1-16)
export PATH="$HOME/.cargo/bin:$PATH"
export RUSTUP_TOOLCHAIN=1.95.0
export T3CODE_DESKTOP_KEEP_OTHER_DEV_APPS=1
unset T3CODE_DESKTOP_DEV_REMOTE_T3_SERVER_ENTRY_PATH T3CODE_DESKTOP_HTTPS_ENDPOINTS
if [[ $mode == dev && -n ${T3CODE_THREAD_ID:-} ]]; then export TALOS_DEV_THREAD_ID="$T3CODE_THREAD_ID"; fi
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
installDependencies() {
  # pnpm refuses to switch stores under an existing install.
  if [[ ! -f node_modules/.modules.yaml ]] || ! grep -q '"virtualStoreDir": ".pnpm"' node_modules/.modules.yaml; then
    export pnpm_config_enable_global_virtual_store=true
  fi
  CI=true pnpm_config_strict_peer_dependencies=false pnpm --filter @t3tools/monorepo \
    --filter "@t3tools/scripts..." --filter "@t3tools/desktop..." --filter "@t3tools/web..." \
    --filter "t3..." install --frozen-lockfile
}
if [[ $mode == dev ]]; then
  installDependencies
  TALOS_SETTINGS_SOURCE="$settingsSource" node talos/prepare.cjs "$@"
  node -e 'require("./talos/preferences.cjs").seedDevSettings(...process.argv.slice(1))' \
    "$settingsSource" "$TALOS_HOME/userdata"
  if [[ ! -e "$TALOS_HOME/userdata/statev2.sqlite" && ! -e "$TALOS_HOME/userdata/state.sqlite" ]]; then
    cp talos/seed-dev.ts.template apps/server/scripts/seed-dev.ts
    node apps/server/scripts/seed-dev.ts --log-level warn
  fi
elif [[ -n ${buildKey:-} ]]; then
  cache="$HOME/Library/Caches/TalosDev/$(printf '%s' "$common" | shasum -a 256 | cut -c1-16)"
  # Publish complete entries only. APFS clones keep editable worktrees independent.
  publish() (
    dir="$cache/$1"
    mkdir -p "$dir" && shlock -p "$$" -f "$dir/lock" || exit 0
    trap 'rm -rf "$dir/tmp"; rm -f "$dir/lock"' EXIT
    [[ ! -d "$dir/$2" ]] || exit 0
    rm -rf "$dir/tmp"
    cp -cR "$3" "$dir/tmp" && mv "$dir/tmp" "$dir/$2" || exit 0
    (cd "$dir" && ls -t -d [a-f0-9]*-* | tail -n +5 | while read -r old; do rm -rf "./$old"; done)
  )
  bundle() (
    app=$1 key=$2 output=$3 entry=$4
    if [[ $app == desktop && ! -f "$output/preload.cjs" ]]; then rm -f "$dev/$app.key"; fi
    if [[ -f "$dev/$app.key" && $(cat "$dev/$app.key") == "$key" && -f "$output/$entry" ]]; then
      echo "Keeping $app bundle"
      exit 0
    fi
    rm -f "$dev/$app.key"
    rm -rf "$output"
    if [[ -f "$cache/$app/$key/$entry" ]] && cp -cR "$cache/$app/$key" "$output"; then
      echo "Restored $app bundle"
    else
      echo "Building $app bundle"
      rm -rf "$output"
      (cd "apps/$app" && vp pack)
      test -f "$output/$entry"
      publish "$app" "$key" "$output"
    fi
    echo "$key" > "$dev/$app.key"
  )
  (
    trap 'wait' EXIT
    seed=
    if [[ ${incremental:-} != 1 ]]; then
      # Fresh checkout timestamps make Cargo recompile identical sources.
      (
        crate=native/resource-monitor
        monitor="$cache/resource-monitor"
        mkdir -p "$crate/target/release"
        rm -f "$crate/target/release/t3-resource-monitor"
        if mkdir -p "$monitor" && shlock -p "$$" -f "$cache/monitor.lock"; then
          trap 'rm -f "$cache/monitor.lock"' EXIT
          rsync -rc --delete --exclude=/target/ "$crate/" "$monitor/"
          cargo build --locked --release --manifest-path "$monitor/Cargo.toml" --target-dir "$monitor/target"
          cp "$monitor/target/release/t3-resource-monitor" "$crate/target/release/"
        else
          cargo build --locked --release --manifest-path "$crate/Cargo.toml"
        fi
      ) &
      node apps/desktop/scripts/build-apple-speech.mjs &
      installDependencies
      if [[ -f "$cache/overlay/$buildKey/changes" ]] &&
         git apply --whitespace=nowarn "$cache/overlay/$buildKey/changes"; then
        echo "Restored desktop overlay"
      else
        TALOS_SETTINGS_SOURCE="$settingsSource" node talos/prepare.cjs --desktop
        mkdir "$snapshot/overlay"
        git -c core.compression=0 add -A
        git diff --cached --binary --no-renames --no-ext-diff --no-textconv -- \
          . ':!apps/mobile' ':!apps/mobile-nitro' ':!.talos-dev' > "$snapshot/overlay/changes"
        publish overlay "$buildKey" "$snapshot/overlay" &
      fi
    fi
    rm -rf apps/web/dist
    bundle server "$serverKey" apps/server/dist bin.mjs &
    server=$!
    node apps/desktop/scripts/build-preview-annotation-css.mjs
    bundle desktop "$desktopKey" apps/desktop/dist-electron main.cjs &
    desktop=$!
    TALOS_PREPARE_DESKTOP=1 node -e "import('./apps/desktop/scripts/electron-launcher.mjs').then(m => m.resolveElectronLaunchCommand())" &
    launcher=$!
    node -e 'require("./talos/preferences.cjs").seedDevSettings(...process.argv.slice(1))' \
      "$settingsSource" "$TALOS_HOME/userdata"
    if [[ ! -e "$TALOS_HOME/userdata/statev2.sqlite" && ! -e "$TALOS_HOME/userdata/state.sqlite" ]]; then
      cp talos/seed-dev.ts.template apps/server/scripts/seed-dev.ts
      node apps/server/scripts/seed-dev.ts --log-level warn &
      seed=$!
    fi
    if [[ ${incremental:-} == 1 ]]; then
      printf '%s\0' apps/desktop/src/preview/AnnotationStyles.generated.ts >> "$snapshot/changes"
      GIT_INDEX_FILE="$dev/prepared.index" git --literal-pathspecs -c core.compression=0 add \
        --pathspec-from-file="$snapshot/changes" --pathspec-file-nul
    else
      cp "$snapshot/git/index" "$dev/prepared.index"
      GIT_INDEX_FILE="$dev/prepared.index" git -c core.compression=0 add -A
    fi
    wait "$server"
    wait "$desktop"
    wait "$launcher"
    if [[ -n $seed ]]; then wait "$seed"; fi
  )
  echo "$buildKey" > "$dev/ready"
fi
if [[ $prepareOnly == 1 ]]; then exit 0; fi
rm -f "$dev/preparing" apps/server/node_modules/.talos-server-resolutions
node talos/watch-dev.cjs "$root" "$mode" &
watcher=$!
node scripts/dev-runner.ts "$mode" --home-dir "$TALOS_HOME" --no-seed
