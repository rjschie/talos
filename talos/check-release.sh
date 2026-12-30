#!/bin/bash
set -euo pipefail
: "${COMMIT:?}" "${VERSION:?}"
[[ "$VERSION" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || { echo "Expected X.Y.Z" >&2; exit 1; }
[[ "$COMMIT" =~ ^[0-9a-f]{40}$ ]] || { echo "Invalid commit SHA" >&2; exit 1; }
# Only first-parent Talos revisions. A sync also makes upstream commits ancestors.
git rev-list --first-parent "$1" | grep -Fx "$COMMIT" >/dev/null
git cat-file -e "$COMMIT:talos/package-mac.sh"
[[ "$(bash talos/latest-tag.sh)" == "v$VERSION $COMMIT" ]] || { echo "Expected the latest stable Talos tag on this commit" >&2; exit 1; }
