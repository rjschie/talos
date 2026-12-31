# Source from the repository root before changing to a disposable checkout.
export PATH="$HOME/.local/bin:$PATH:/opt/homebrew/bin:/usr/local/bin"
node_version=$(plutil -extract engines.node raw package.json)
manager=$(plutil -extract packageManager raw package.json)
pnpm_tool=${manager%%+*}
if ! node_bin=$(mise which --tool "node@$node_version" node) ||
   ! pnpm_bin=$(mise which --tool "$pnpm_tool" pnpm); then
  echo "Install mise and run mise install node@$node_version $pnpm_tool" >&2
  exit 1
fi
export PATH="${node_bin%/*}:${pnpm_bin%/*}:$PATH"
[[ $(node -p process.versions.node) == "$node_version" ]] || exit 1
