#!/bin/bash
set -euo pipefail
repo=rjschie/talos
branch=talos/xcloud-prototype
sha=$(git rev-parse HEAD)
api="$HOME/Library/Application Support/TalosBuilder/ios/testflight-api.cjs"
[[ -f "$api" && $(gh api "repos/$repo/commits/$branch" --jq .sha) == "$sha" ]]
run=$(gh api -H 'X-GitHub-Api-Version: 2026-03-10' "repos/$repo/actions/workflows/talos-release.yml/dispatches" \
  -f ref="$branch" -f "inputs[version]=0.0.0" -f "inputs[commit]=$sha" --jq .workflow_run_id)
[[ "$run" =~ ^[0-9]+$ ]]
echo "https://github.com/$repo/actions/runs/$run"
# Keep the Apple API key off GitHub. Start the Mac as soon as the draft is ready.
for ((i=0; i<120; i++)); do
  status=$(gh api "repos/$repo/actions/runs/$run/jobs" --jq '.jobs[] | select(.name=="xcloud") | .conclusion')
  case "$status" in
    success) break ;;
    null|"") sleep 10 ;;
    *) echo "Bundle handoff failed ($status)" >&2; exit 1 ;;
  esac
done
[[ "$status" == success && $(gh api "repos/$repo/commits/$branch" --jq .sha) == "$sha" ]]
node - "$api" <<'JS'
const api = require(process.argv[2]);
const workflow = { data: { type: "ciWorkflows", id: "480A2786-FEA0-43E2-AD12-12C91C9B197F" } };
const sourceBranchOrTag = { data: { type: "scmGitReferences", id: "dcb724cb-dccc-447f-8905-5f9893d2ca30" } };
api("ciBuildRuns", {type:"ciBuildRuns", relationships:{workflow, sourceBranchOrTag}})
  .then(run => console.log("Xcode Cloud build", run.attributes.number, run.id));
JS
