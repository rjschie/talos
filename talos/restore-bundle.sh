#!/bin/bash
set -euo pipefail
node talos/prepare.cjs --packaging
node .github/scripts/set-release-version.cjs "${VERSION:?}"
tar -xf - < "${RUNNER_TEMP:?}/bundle.tar"
test -s apps/server/dist/client/index.html
test -s apps/desktop/dist-electron/main.cjs
