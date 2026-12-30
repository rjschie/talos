#!/bin/bash
set -euo pipefail
repo=rjschie/talos
branch=talos/xcloud-prototype
sha=$(git rev-parse HEAD)
[[ $(gh api "repos/$repo/commits/$branch" --jq .sha) == "$sha" ]]
run=$(gh api -H 'X-GitHub-Api-Version: 2026-03-10' "repos/$repo/actions/workflows/talos-release.yml/dispatches" \
  -f ref="$branch" -f "inputs[version]=0.0.0" -f "inputs[commit]=$sha" --jq .workflow_run_id)
[[ "$run" =~ ^[0-9]+$ ]]
echo "https://github.com/$repo/actions/runs/$run"
