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

## Release Talos

Push feature work on branches. Pushes to main run validation only. Scheduled and manual upstream sync require the repository variable `TALOS_UPSTREAM_SYNC=true`. Leave it unset until the first Talos release has shipped. A successful daily upstream sync advances main and creates a stable Talos tag in one atomic push. The first automatic tag is `v0.2.0`. Subsequent syncs increment the patch number of the highest stable Talos tag, including manual tags.

To release a batch of your own changes, push a new, higher `vX.Y.Z` tag on the chosen first-parent commit of main. Both annotated and lightweight tags work. The tag authorizes publication. Preview and nightly tags are ignored.

The Mac login agent checks the fork every 15 minutes. If several tags arrive while offline, only the highest stable version ships. It dispatches **Package Talos** for Windows and Linux at the same commit and builds the Apple Silicon server and desktop locally. It retries failures and stops a superseded build before promotion. Windows packages are unsigned. The release includes the upstream pin in BUILD.txt. No job deploys to a running VPS.

The builder needs Xcode, pnpm, jq, authenticated GitHub CLI access to the fork, Rust 1.95.0 via rustup and one Developer ID Application identity in the login Keychain. Use `~/Library/Application Support/TalosBuilder` for the pinned Node distribution under `node/` and private `signing.json` containing the App Store Connect key ID as `id` and issuer ID as `issuer`. The login Keychain generic password uses service `talos-notary`, the key ID as account and the base64 P8 as value. Run `bash talos/install-mac-agent.sh` from the checkout to install. Check `agent.log` in the builder directory for failures.

## Build an internal TestFlight candidate

From a committed Talos checkout on an Apple Silicon Mac, sign in to the developer team in Xcode. Install the pinned Node version, pnpm and CocoaPods with the Ruby xcodeproj gem. Set `TALOS_APPLE_TEAM_ID` to the signing team ID. Run `bash talos/testflight.sh 0.1.0 1` with the desired marketing version and a fresh build number.

The script generates the production iOS project in a disposable checkout under Library/Caches. It archives the app and both extensions, exports an internal-only IPA and checks the distribution signatures, App Group, production push entitlement, versions and disabled Expo updates. It does not upload, tag or publish. The App Store Connect record must use `com.rjschie.talos`. Remove the printed build directory after retaining the archive and export.
