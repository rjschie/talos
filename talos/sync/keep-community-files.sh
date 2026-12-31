#!/usr/bin/env bash
set -euo pipefail

paths=(
  CONTRIBUTING.md SECURITY.md .github/SECURITY.md .github/README.md
  .github/VOUCHED.td .github/TRIAGE_EXEMPTIONS.td
  .github/ISSUE_TEMPLATE .github/pull_request_template.md
)

# Replay operates only on a temporary index. Live sync also updates the checkout.
if [[ $1 == HEAD ]]; then
  git rev-parse --verify MERGE_HEAD >/dev/null
  remove=(-qrf)
  restore=(--staged --worktree)
else
  : "${GIT_INDEX_FILE:?Replay requires a temporary index}"
  remove=(-qrf --cached)
  restore=(--staged)
fi

# A modify/delete conflict has no Talos blob to restore. Clear those entries too.
git rm "${remove[@]}" --ignore-unmatch -- "${paths[@]}"
git ls-tree -rz --name-only "$1" -- "${paths[@]}" |
  git --literal-pathspecs restore --source="$1" "${restore[@]}" --pathspec-from-file=- --pathspec-file-nul
