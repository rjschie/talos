# Source from the repository root before changing to a disposable checkout.
export PATH="$HOME/.local/bin:$PATH:/opt/homebrew/bin:/usr/local/bin"
node_version=$(plutil -extract engines.node raw package.json)
if ! node_root=$(mise where "node@$node_version"); then
  echo "Install mise and run mise install node@$node_version" >&2
  exit 1
fi
export PATH="$node_root/bin:$PATH"
[[ $(node -p process.versions.node) == "$node_version" ]] || exit 1
