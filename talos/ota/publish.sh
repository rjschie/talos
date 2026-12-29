#!/bin/bash
set -euo pipefail
files=(ios-ota/update.json)
if [[ "$MODE" != rollback ]]; then
  shopt -s nullglob
  files+=(ios-ota/*.hbc ios-ota/*.png ios-ota/*.jpg)
fi
gh release create "$TAG" -R rjschie/talos-ota --draft --title "iOS $MODE $TAG" --notes "" "${files[@]}"
gh release view "$TAG" -R rjschie/talos-ota --json assets |
  jq -er '.assets[] | [.digest, .name] | @tsv' > "$RUNNER_TEMP/assets"
[[ $(wc -l < "$RUNNER_TEMP/assets") -eq ${#files[@]} ]]
for file in "${files[@]}"; do
  digest=$(shasum -a 256 "$file" | cut -d' ' -f1)
  grep -Fxq "sha256:$digest"$'\t'"${file##*/}" "$RUNNER_TEMP/assets"
done
gh release edit "$TAG" -R rjschie/talos-ota --draft=false --latest
