# A second loopback server for the Atlas project. Keep its address stable for saved clients.
studio="$dev/studio"
port=$((20000 + 16#${key:0:6} % 20000))
cli=apps/server/src/bin.ts
seed_profile() {
  local home="$1" project="$2" topic="$3" secondary="$4"
  local repo="$home/dev/$project" worktree="$home/worktrees/$project/$topic"
  if [[ ! -e "$home/userdata/statev2.sqlite" && ! -e "$home/userdata/state.sqlite" ]]; then
    GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=commit.gpgSign GIT_CONFIG_VALUE_0=false \
      TALOS_HOME="$home" TALOS_DEV_STUDIO="$secondary" TALOS_DEV_BRANCH="feature/$topic" \
      TALOS_DEV_WORKTREE="$worktree" node apps/server/scripts/seed-dev.ts --log-level warn
    if [[ "$secondary" == true ]]; then
      node "$cli" environment name Studio --base-dir "$home"
    fi
    git init -q -b main "$repo"
    git -C "$repo" add README.md
    git -C "$repo" -c user.name=Talos -c user.email=dev@localhost -c commit.gpgSign=false \
      -c core.hooksPath=/dev/null commit -qm "docs: seed $project"
    git -C "$repo" worktree add -q -b "feature/$topic" "$worktree"
  fi
}

prepare_profiles() {
  cp talos/useDevStudio.ts.template apps/web/src/components/useDevStudio.ts
  if [[ ! -e "$TALOS_HOME/userdata/statev2.sqlite" && ! -e "$TALOS_HOME/userdata/state.sqlite" ]]; then
    mkdir -p "$studio/userdata"
  fi
  if [[ -d "$studio" ]]; then
    cp talos/seed-dev.ts.template apps/server/scripts/seed-dev.ts
  fi
}

seed_profiles() {
  if [[ -d "$studio" ]]; then
    seed_profile "$TALOS_HOME" orchard frost-alerts false
    seed_profile "$studio" atlas map-pins true
  fi
}

start_studio() {
  TALOS_HOME="$studio" T3CODE_TELEMETRY_ENABLED=0 T3CODE_LAN=0 T3CODE_TAILSCALE_SERVE=0 \
    node "$cli" serve --host 127.0.0.1 --port "$port" --no-browser \
    >"$studio/server.log" 2>&1 &
  studioPid=$!
  for ((attempt=0; attempt<200; attempt++)); do
    if grep -q "\"pid\":$studioPid," "$studio/userdata/server-runtime.json" 2>/dev/null; then break; fi
    if ! kill -0 "$studioPid" 2>/dev/null || ((attempt == 199)); then
      echo "Studio failed to start. See $studio/server.log" >&2
      exit 1
    fi
    sleep 0.1
  done
  VITE_TALOS_STUDIO_ID="$(cat "$studio/userdata/environment-id")"
  export VITE_TALOS_STUDIO_ID
  # Only a full-access peer link can issue a pairing for an authenticated Dev client.
  if [[ ! -f "$studio/linked" ]]; then
    node "$cli" auth pairing create --base-dir "$studio" --json |
      node -pe "process.argv[1] + ' ' + JSON.parse(require('fs').readFileSync(0)).credential" "http://127.0.0.1:$port" |
      node "$cli" environment link --from - --access full-access --log-level warn
    touch "$studio/linked"
  fi
}
