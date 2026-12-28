# Building Talos

The tracked app sources follow upstream. Running them directly starts T3 Code. Build Talos from a clean local copy of a committed revision. From the repository root, run

```sh
build=$(mktemp -d)
git clone --local --no-checkout . "$build"
cd "$build"
git sparse-checkout set --no-cone '/*' '!/.repos/'
git checkout --detach HEAD
git remote remove origin
vp i
node talos/prepare.cjs
vp run build:desktop
```

The overlay changes the disposable checkout. Keep edits here in the fork and recreate the build directory when the fork changes. The CLI launcher is `talos`. The archive still contains a binary named `t3`. Installers must ship as Talos release assets. The upstream scripts in the source tree install T3 Code.

## Replaying stable upgrades

Stage the fork changes and run `node talos/replay.cjs` from the repository root after each significant separation change. The script uses a temporary Git index. It transplants the fork onto the oldest pinned release, merges five consecutive pins, checks the overlay at each release and compares the final tree with the staged fork. A failed step exits with the conflict paths or failed assertion. Releases before the fork existed simulate how the current fork would have merged.

Pushes to `talos/**` branches also run the replay with read-only permissions. Daily sync rotates `releases` when it pins a new stable release. CI runs the replay before building the candidate. Historical checks cover source transformations. Only the newest candidate gets dependency installation, translation regeneration, runtime tests and a Linux package smoke test. Never resolve a conflict by accepting an upstream workflow into the active workflow directory.

## Import T3 history once

Use the Talos source checkout with its dependencies installed and the repository's Node version. Finish or cancel active runs, quit both apps and stop their background servers. Use your own trusted T3 data on the same machine. The importer expects a T3 userdata directory at SQLite migration 185 and a new or empty Talos home.

```sh
node talos/import.cjs "$HOME/.t3/userdata" "$HOME/.talos"
```

The command stages the database, committed WAL entries and referenced attachments beside the destination. It publishes them together after validation. If it fails, fix the reported problem and repeat the command. Keep T3 installed until you have checked your history. The import retains existing workspace and worktree paths, so edits to those files affect both apps.

Start Talos to generate a new host identity. Pair devices again and reconnect accounts. Review paused schedules and workflows before resuming them. Recreate webhook credentials and guest links as needed. Project auto-pull and PR watches are off.

## Package a release

Run **Package Talos** on main for a manual build. Stable sync calls the same workflow with the exact commit it promoted. The patch number in 0.2.N counts first-parent commits since the history importer landed. Retrying a commit keeps its version. Server archives retain the internal t3 prefix required by the installer, SSH and WSL.

By default, builds produce short-lived Actions artifacts only. The matrix builds Linux x64 and arm64 servers, Apple Silicon and Windows x64 servers, and desktop installers for Apple Silicon, Windows x64 and Linux x64. Windows embeds the same Linux x64 server. No job changes a running VPS.

For distribution, restrict the GitHub environment `talos-signing` to the main branch. Set its secrets `CSC_LINK` (base64 Developer ID Application P12), `CSC_KEY_PASSWORD`, `APPLE_API_KEY_BASE64` (base64 P8), `APPLE_API_KEY_ID` and `APPLE_API_ISSUER`. Enable the repository variable `TALOS_PUBLISH=true` only when ready for automatic publication. This enables macOS signing and notarization. Windows builds are unsigned.

Publication checks main again, stages a draft, makes the files available on a prerelease, then downloads and verifies the server archives before marking the release latest. Rerun failed jobs on the same commit to resume. A public release is never overwritten. Keep the protected release tag in place.
