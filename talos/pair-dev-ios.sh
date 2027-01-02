#!/usr/bin/env bash
# Send one-time links privately to this phone. Metro is readable by other LAN clients.
set -euo pipefail
umask 077
root=$(cd "$(dirname "$0")/.." && pwd -P)
dev="$root/.talos/dev"
home="$dev/profile"
runtime="$home/userdata/server-runtime.json"
device=${1:?Expected the paired iPhone UDID}
lan=${2:?Expected the Mac LAN address}
[[ -f "$root/.talos/ios/run.lock" && ! -L "$dev" && ! -L "$home" && ! -L "$home/userdata" ]] || exit 1
if [[ ! -f "$dev/run.lock" ]] || ! kill -0 "$(cat "$dev/run.lock")" 2>/dev/null; then
  echo "Start this checkout with bash talos/run-dev.sh first." >&2
  exit 1
fi

# A desktop backend that started before the phone build is listening on loopback.
if [[ $(jq -r '.host' "$runtime" 2>/dev/null || true) == 127.0.0.1 ]]; then
  touch "$dev/build/apps/server/node_modules/.talos-server-ready"
fi
tailnet=$(tailscale ip -4 2>/dev/null | head -1 || true)
addresses=("$lan")
if [[ -n $tailnet && $tailnet != "$lan" ]]; then addresses+=("$tailnet"); fi
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
for ((attempt=0; attempt<180; attempt++)); do
  port=$(jq -er 'select(.devUrl and .host == "0.0.0.0") | .port' "$runtime" 2>/dev/null || true)
  if [[ -n $port && -s "$home/userdata/environment-id" ]]; then
    id=$(cat "$home/userdata/environment-id")
    if curl --noproxy '*' -fs --max-time 2 "http://127.0.0.1:$port/.well-known/t3/environment" |
      jq -e --arg id "$id" '.environmentId == $id' >/dev/null; then break; fi
  fi
  sleep 1
done
if ((attempt == 180)); then echo "Talos Dev did not become reachable on the private network." >&2; exit 1; fi
cd "$dev/build"
for address in "${addresses[@]}"; do
  [[ $address =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 1
  origin="http://$address:$port"
  if ! curl --noproxy '*' -fs --max-time 3 "$origin/.well-known/t3/environment" |
    jq -e --arg id "$id" '.environmentId == $id' >/dev/null; then
    echo "Skipping unreachable Talos Dev address $address" >&2
    continue
  fi
  TALOS_HOME="$home" TALOS_PORT="$port" node apps/server/src/bin.ts auth pairing create \
    --base-dir "$home" --base-url "$origin" --ttl 30m --label "Talos Dev iPhone" --json |
    jq -ce '{url: .pairUrl, expires: .expiresAt} | select(.url and .expires)' >>"$tmp/links"
  echo "Verified Talos Dev at $origin"
done
jq -se --arg id "$id" 'select(length > 0) | {id: $id, urls: map(.url), expires: (map(.expires) | min)}' \
  "$tmp/links" >"$tmp/talos-dev-pairing.json"
xcrun devicectl device copy to --device "$device" --domain-type appDataContainer \
  --domain-identifier com.rjschie.talos.dev --source "$tmp/talos-dev-pairing.json" \
  --destination Library/Caches/talos-dev-pairing.json --quiet
echo "Talos Dev pairing ready for the next app launch (30 minutes)."
