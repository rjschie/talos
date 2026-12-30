#!/bin/bash
set -euo pipefail
repo=rjschie/talos
tag=${CI_BRANCH:?}
# Linux may still be uploading while this runner installs dependencies.
for ((i=0; i<120; i++)); do
  if draft=$(gh release view "$tag" -R "$repo" --json isDraft,targetCommitish,assets 2>/dev/null) &&
    jq -e 'any(.assets[]; .state == "uploaded")' <<<"$draft" >/dev/null; then
    break
  fi
  sleep 5
done
asset=$(jq -er --arg sha "$CI_COMMIT" '
  select(.isDraft and .targetCommitish == $sha and (.assets | length == 1))
  | .assets[0].name | select(test("^js-[0-9]+\\.zip$"))
' <<<"$draft")
id=${asset#js-}
# Fetch public provenance independently of the draft. A draft writer must
# never be able to substitute arbitrary code for the signing job.
api=https://api.github.com/repos/$repo/actions
fetch_metadata() {
  local delay status code
  local output="${RUNNER_TEMP:?}/bundle-metadata.json"
  for delay in 5 15 30 60 0; do
    if status=$(curl -fsSL --max-time 60 -o "$output" -w '%{http_code}' "$1"); then
      cat "$output"
      return
    else
      code=$?
    fi
    case "$code:$status" in
      6:*|7:*|18:*|28:*|35:*|52:*|56:*|92:*|22:408|22:429|22:500|22:502|22:503|22:504) ;;
      *) return "$code" ;;
    esac
    (( delay )) || return "$code"
    echo "Bundle metadata request failed (curl $code, HTTP $status). Retrying in ${delay}s." >&2
    sleep "$delay"
  done
}
artifact=$(fetch_metadata "$api/artifacts/${id%.zip}")
run=$(jq -er 'select(.name == "js-bundle" and (.expired | not)) | .workflow_run.id' <<<"$artifact")
fetch_metadata "$api/runs/$run" | jq -e --arg sha "$CI_COMMIT" --arg version "$VERSION" --arg bridge "$tag" '
  ("talos-cloud-mac-" + (.id|tostring) + "-" + (.run_attempt|tostring) + "-v" + $version) == $bridge and
  (.event == "workflow_dispatch" or .event == "push") and .path == ".github/workflows/talos-release.yml" and
  .head_repository.full_name == "rjschie/talos" and .head_sha == $sha and
  (if $version == "0.0.0" then .event == "workflow_dispatch" and .head_branch == "main"
   else .head_branch == ("v" + $version) or .head_branch == "main" end)
' >/dev/null
digest=$(jq -er '.digest | capture("^sha256:(?<hash>[0-9a-f]{64})$").hash' <<<"$artifact")
cd "${RUNNER_TEMP:?}"
gh release download "$tag" -R "$repo" --pattern "$asset"
echo "$digest  $asset" | shasum -a 256 -c -
unzip -p "$asset" bundle.tar > bundle.tar
echo "$asset" > bundle-name
