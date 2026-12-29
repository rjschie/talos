#!/bin/bash
set -euo pipefail
: "${VERSION:?}" "${RUNNER_TEMP:?}" "${TALOS_BUILDER:?}"
source talos/package-mac.sh
prepare_mac
[[ -s "$TALOS_BUILDER/signing.json" ]] || { echo "Missing signing.json" >&2; exit 1; }
export APPLE_API_KEY_ID APPLE_API_ISSUER APPLE_API_KEY T3CODE_CLI_MAC_SIGN_IDENTITY
APPLE_API_KEY_ID=$(jq -er .id "$TALOS_BUILDER/signing.json")
APPLE_API_ISSUER=$(jq -er .issuer "$TALOS_BUILDER/signing.json")
APPLE_API_KEY="$RUNNER_TEMP/AuthKey_$APPLE_API_KEY_ID.p8"
security find-generic-password -s talos-notary -a "$APPLE_API_KEY_ID" -w | base64 -D >"$APPLE_API_KEY"
package_mac
notarize_mac
