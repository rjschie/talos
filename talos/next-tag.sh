#!/bin/bash
set -euo pipefail
latest=$(bash talos/latest-tag.sh)
tag=${latest%% *}
if [[ -z "$tag" ]]; then
  echo v0.2.0
else
  echo "${tag%.*}.$((${tag##*.} + 1))"
fi
