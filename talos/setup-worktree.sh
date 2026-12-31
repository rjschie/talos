#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/bin:$PATH:/opt/homebrew/bin:/usr/local/bin"
# Use the main checkout's vp only until the worktree has installed its own.
bin="$PWD/node_modules/.bin"
if [[ ! -x "$bin/vp" ]]; then
  bin="$T3CODE_PROJECT_ROOT/node_modules/.bin"
fi
export PATH="$bin:$PATH"
export MISE_ACTIVATE_AGGRESSIVE=1
exec mise exec -- node scripts/setup-worktree.ts
