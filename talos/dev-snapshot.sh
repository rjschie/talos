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
if ! shlock -p "$$" -f "$dev/run.lock"; then
  echo "Talos Dev is already running for $root" >&2
  exit 1
fi
cleanup() {
  if [[ -n ${watcher:-} ]]; then kill "$watcher" 2>/dev/null || true; fi
  if [[ -n ${metro:-} ]]; then kill "$metro" 2>/dev/null || true; fi
  if [[ -n "$snapshot" ]]; then
    if [[ -f "$build/.git" && $(cat "$build/.git") == "gitdir: $snapshot/git" ]]; then
      rm -f "$build/.git"
    fi
    rm -rf "$snapshot"
  fi
  rm -f "$dev/run.lock"
}
snapshot=
watcher=
metro=
trap cleanup EXIT
if [[ -d "$build" ]]; then
  [[ -f "$build/.talos-dev" && ! -e "$build/.git" && ! -L "$build/.git" ]] || exit 1
else
  mkdir "$build"
  touch "$build/.talos-dev"
fi
# Tailwind needs a Git boundary to skip dependencies. Storage cleanup protects nested
# repositories, so keep the metadata temporary and remove the gitfile on exit.
echo "Preparing Talos Dev from $root"
snapshot=$(cd "$(mktemp -d)" && pwd -P)
git init -q --separate-git-dir="$snapshot/git" "$build"
# Reuse unchanged blobs. Git writes new objects only in the temporary snapshot.
git rev-parse --path-format=absolute --git-path objects > "$snapshot/git/objects/info/alternates"
git -C "$build" clean -fdx -e node_modules/ -e target/ -e .talos-dev -q
git ls-files -co --exclude-standard -z -- . ':!.repos' ':!.talos' |
  git --git-dir="$snapshot/git" --work-tree="$root" update-index --add --remove -z --stdin
cd "$build"
export GIT_CEILING_DIRECTORIES="$dev"
git checkout-index -afu
git -c user.name=Talos -c user.email=dev@localhost -c commit.gpgSign=false \
  -c core.hooksPath=/dev/null commit -qm snapshot --allow-empty
export PATH="$build/node_modules/.bin:$PATH"
