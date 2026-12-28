#!/bin/bash
set -euo pipefail
# A peeled annotated tag and a lightweight tag both resolve to the commit.
git ls-remote --tags --sort=-version:refname https://github.com/rjschie/talos.git |
  awk -F'[/\t]' '{
    if (NF != 4) next
    name=$4
    peeled=sub(/\^\{\}$/, "", name)
    if (!tag && name ~ /^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/) tag=name
    if (tag && tag==name && (!sha || peeled)) sha=$1
  } END {if (tag) print tag, sha}'
