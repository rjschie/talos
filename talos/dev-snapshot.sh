umask 077
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR
cd "$(dirname "$0")/.."
root=$(pwd -P)
dev="$root/.talos/$1"
build="$dev/build"
export PATH="$HOME/.local/bin:$PATH:/opt/homebrew/bin:/usr/local/bin"
PATH=$(MISE_ACTIVATE_AGGRESSIVE=1 mise exec -- printenv PATH)
for dir in "$root/.talos" "$dev" "$build"; do
  [[ ! -L "$dir" ]] || { echo "Refusing symlink: $dir" >&2; exit 1; }
done
mkdir -p "$dev"
if [[ $1 == dev && -f "$dev/preparing" ]]; then
  echo "Waiting for Talos Dev preparation"
  while [[ -f "$dev/preparing" ]] && kill -0 "$(cat "$dev/preparing")" 2>/dev/null; do sleep 0.2; done
fi
if ! shlock -p "$$" -f "$dev/run.lock"; then
  if [[ ${prepareOnly:-} == 1 ]]; then exit 0; fi
  echo "Talos Dev is already running for $root" >&2
  exit 1
fi
cleanup() {
  if [[ -n ${studioPid:-} ]]; then kill "$studioPid" 2>/dev/null || true; fi
  if [[ -n ${watcher:-} ]]; then kill "$watcher" 2>/dev/null || true; fi
  if [[ -n ${metro:-} ]]; then kill "$metro" 2>/dev/null || true; fi
  if [[ -n "$snapshot" ]]; then
    if [[ -f "$build/.git" && $(cat "$build/.git") == "gitdir: $snapshot/git" ]]; then
      rm -f "$build/.git"
    fi
    rm -rf "$snapshot"
  fi
  rm -f "$dev/preparing" "$dev/run.lock"
  if [[ "$dev" == "$root/.talos/ios" ]]; then
    local ready="$root/.talos/dev/build/apps/server/node_modules/.talos-server-ready"
    if [[ -n ${iosDesktopPid:-} && $(cat "$root/.talos/dev/run.lock" 2>/dev/null || true) == "$iosDesktopPid" ]]; then
      local snapshotGit
      snapshotGit=$(sed -n 's/^gitdir: //p' "$root/.talos/dev/build/.git" 2>/dev/null || true)
      if [[ -n "$snapshotGit" && -d "$snapshotGit" ]]; then touch "$(dirname "$snapshotGit")/quit"; fi
    elif [[ -d "$(dirname "$ready")" ]]; then
      touch "$ready"
    fi
  fi
}
snapshot=
studioPid=
watcher=
metro=
trap cleanup EXIT
if [[ $1 == dev ]]; then echo "$$" > "$dev/preparing"; fi
if [[ -d "$build" ]]; then
  [[ -f "$build/.talos-dev" && ! -e "$build/.git" && ! -L "$build/.git" ]] || exit 1
else
  mkdir "$build"
  touch "$build/.talos-dev"
fi
# The watcher compares edits against this snapshot. Remove the gitfile on exit
# so storage cleanup does not treat the build as a nested repository.
echo "Preparing Talos Dev from $root"
snapshot=$(cd "$(mktemp -d)" && pwd -P)
git init -q --separate-git-dir="$snapshot/git" "$build"
# Borrow existing blobs read-only. Only local edits need new objects in the temporary repo.
common=$(git rev-parse --path-format=absolute --git-common-dir)
git rev-parse --path-format=absolute --git-path objects > "$snapshot/git/objects/info/alternates"
# The checkout already selected the tools. A copied mise.toml needs separate trust
# and blocks providers that launch through mise's Node shim.
paths=(. ':!.repos' ':!.talos' ':!/mise.toml')

index=(git --git-dir="$snapshot/git" --work-tree="$root" update-index)
git ls-files -sz -- "${paths[@]}" | "${index[@]}" -z --index-info
git ls-files -moz --exclude-standard -- "${paths[@]}" | "${index[@]}" --add --remove -z --stdin
cd "$build"
export GIT_CEILING_DIRECTORIES="$dev"
# Restore against the last checkout's stat data so Git only rewrites changed files.
tree=$(git write-tree)
commit=$(git -c user.name=Talos -c user.email=dev@localhost commit-tree "$tree" -m snapshot)
git update-ref HEAD "$commit"
export PATH="$build/node_modules/.bin:$PATH"
if [[ ${mode:-} == dev ]]; then
  rm -f "$dev/ready"
elif [[ $1 == dev ]]; then
  tag=$(git -C "$root" tag --merged HEAD --sort=-version:refname | awk '/^v[0-9]+\.[0-9]+\.[0-9]+$/ && !tag {tag=$0} END {print tag}')
  baseKey=$(node -e 'const env = Object.entries(process.env).filter(([k]) => /^(APP_VERSION$|VITE_|VERCEL_|GITHUB_REPOSITORY$|T3CODE_(CLERK_|RELAY_|DESKTOP_UPDATE_|WEB_|TELEMETRY_CHANNEL|PACK_EXE|CLI_ASSET_DIR|CONNECT_))/.test(k)).sort();
    console.log(require("node:crypto").createHash("sha256").update(JSON.stringify([process.version,process.arch,env,process.argv])).digest("hex"))' "$tag" "$(git ls-tree HEAD | grep -Ev $'\t(apps|packages|docs|.*\.md)$')")
  sharedKey="$baseKey-$(git rev-parse HEAD:packages)"
  serverKey="$sharedKey-$(git rev-parse HEAD:apps/server)"
  desktopKey="$sharedKey-$(git rev-parse HEAD:apps/desktop)"
  buildKey="$sharedKey-$(git rev-parse HEAD:apps/server HEAD:apps/desktop HEAD:apps/web | shasum -a 256 | cut -c1-32)"
  if [[ -f "$dev/server.key" && -f "$dev/desktop.key" && -f "$dev/ready" && $(cat "$dev/ready") == "$buildKey" && -f "$dev/prepared.index" &&
        -f apps/desktop/dist-electron/main.cjs && -f apps/desktop/dist-electron/preload.cjs &&
        -x node_modules/.bin/vp && -f apps/server/dist/bin.mjs ]] &&
     GIT_INDEX_FILE="$dev/prepared.index" git diff-files --quiet &&
     [[ -z $(GIT_INDEX_FILE="$dev/prepared.index" git ls-files -o --exclude-standard) ]]; then
    echo "Reusing prepared Talos Dev build"
    buildKey=
    return
  fi
  # Compare the original sources, not the transformed files. Include edits mirrored
  # by the live watcher so reverting an edit also restores the disposable copy.
  if [[ -f "$dev/ready" && $(cat "$dev/ready") == "$baseKey-"* &&
        -f "$dev/checkout.index" && -f "$dev/prepared.index" && -x node_modules/.bin/vp ]]; then
    GIT_INDEX_FILE="$dev/checkout.index" git diff-index --cached --no-renames --name-only -z HEAD -- \
      apps/web apps/server apps/desktop packages > "$snapshot/changes"
    GIT_INDEX_FILE="$dev/prepared.index" git diff-files --name-only -z >> "$snapshot/changes"
    GIT_INDEX_FILE="$dev/prepared.index" git ls-files -oz --exclude-standard >> "$snapshot/changes"
    rm -f "$dev/ready"
    if node talos/prepare.cjs --incremental "$snapshot/changes"; then
      echo "Updated edited sources"
      cp "$snapshot/git/index" "$dev/checkout.index"
      incremental=1
      return
    fi
  fi
  rm -f "$dev/ready"
fi
rm "$snapshot/git/index"
if [[ -f "$dev/checkout.index" ]]; then
  cp "$dev/checkout.index" "$snapshot/git/index"
fi
git clean -fdx -e node_modules/ -e target/ -e .talos-dev -e /native/apple-speech/build/ -q
git -c checkout.workers=4 read-tree --reset -u "$tree"
cp "$snapshot/git/index" "$snapshot/checkout.index"
mv "$snapshot/checkout.index" "$dev/checkout.index"
