# Building Talos

On macOS, install mise. Review [mise.toml](../mise.toml), then run `mise trust && mise install` from the repository root. The local launchers use mise to read Node from `engines.node` and pnpm from `packageManager` in `package.json` before switching to the build directory.

To launch the current commit locally, run `bash talos/run-mac.sh`. It builds the current commit in `~/Library/Caches/TalosDesktop/<commit>` and reuses that build on later launches. Uncommitted edits stay out of the build. Quit Talos before deleting old build directories. Your profile lives separately in `~/.talos` by default.

For browser checks on macOS, choose **Run Talos Dev Web** or run `bash talos/run-dev.sh --web`. Open the printed pairing URL. Vite and the local server pick up source edits without launching Electron, building the Rust process monitor or generating desktop and mobile translations. Web and desktop share the worktree's Dev profile and build directory. Stop one before starting the other.

For desktop development on macOS, choose **Run Talos Dev** or run `bash talos/run-dev.sh`. The launcher snapshots tracked and nonignored files except `.repos` and `.talos` into `.talos/dev/build/` and applies the overlay there. Each worktree gets its own profile under `.talos/dev/profile/`. Removing the worktree deletes both directories, including its Dev threads and sample projects. The dev runner prints its ports. No production history or pairings are copied.

Setup Worktree uses mise and pnpm to install the locked dependencies, including the local `vp` executable. On macOS it also prepares Talos Dev in parallel. New worktrees and disposable builds use pnpm's global virtual store. Use `pnpm_config_enable_global_virtual_store=true mise exec -- pnpm install --frozen-lockfile` to keep that layout on manual installs. Plain `pnpm install` can recreate a local store. Existing local installs keep their layout. Cargo shares the resource monitor build across worktrees with identical monitor sources and checks the toolchain and build flags when needed.

Talos keeps the last four versions of each desktop overlay, server bundle and Electron bundle under `~/Library/Caches/TalosDev`. Ordinary source edits update the prepared copy in place. Changes to shared packages rebuild both bundles. Vite serves the local renderer. The first non-loopback browser request starts the static web build and the browser reloads while it waits.

Setup leaves the app closed. Run Talos Dev waits for preparation if needed and reuses the build while the source snapshot, version and build settings match. If setup was skipped, the first launch prepares the build.

When creating a profile, Talos Dev copies portable settings from your Talos profile and selects Grove. It skips accounts, browser profiles, project actions and shortcuts. Existing settings files stay untouched. Fresh mobile Dev installs start with Grove and copy compatible display, notification and composer preferences. Dev builds use the highest stable Talos tag reachable from the checkout. About lists the upstream T3 Code version separately.

Fresh web and desktop Dev profiles start two local servers. Orchard and Lantern run on the main host. Atlas runs on Studio, a second loopback server with its own profile. Dev links Studio with full access so the client can pair automatically. Both servers stop with the launcher. Existing single-host profiles keep their data and layout.

The five active threads cover the main checkout and a Git worktree on each host, plus Lantern, a plain folder. The composer context bar defaults to on in Dev. Change it under Settings → Appearance → Advanced. The seed also includes 12 settled and five archived threads. Edits and deletions survive restarts.

The launcher watches the original worktree's `src` in web, desktop, server and shared packages. Edits to Talos overlay modules and `talos/files/` overrides also update those sources. The web renderer hot reloads changed files. The local backend runs TypeScript directly. Saving ordinary server code restarts just the backend. Changes to imports or exports trigger a bundle check first. Connections briefly drop and in-memory work can be interrupted. A failed build leaves the previous backend running. Desktop or shared package edits can restart Electron. Changes to dependencies, build configuration, translations, the launcher or the watcher take effect on restart. Switching branches while the watcher runs can mix files from different revisions. Each launch discards edits inside the build directory.

Run `node --test talos/web-build.test.cjs` in the source checkout after installing dependencies to check Tailwind scanning without Git.

## Project action terminals

In `talos.json`, set `openTerminal` to `true` to show the terminal when an action starts. Set `closeOnSuccess` to `true` to give the action its own terminal and close it after a successful exit. This defaults to on for `runOnWorktreeCreate` actions and off for other actions. A failed or interrupted action leaves its terminal available for inspection.

## Run Talos Dev on an iPhone

Choose **Run Talos Dev iOS** in the worktree's project scripts or run `bash talos/run-dev-ios.sh`. Pair your iPhone in Xcode, enable Developer Mode and keep it unlocked for launch. Use the same LAN as the Mac and allow Local Network access. Install CocoaPods, the Ruby xcodeproj gem and jq. Sign in to the Talos team in Xcode with an Apple Development certificate. Set `TALOS_APPLE_TEAM_ID` to override the certificate's team or `TALOS_IOS_DEVICE` to pick a paired iPhone by UDID.

The script snapshots local edits in `.talos/ios/build`, installs Talos Dev alongside TestFlight and opens it against this worktree's Metro server. Keep the script running while editing `apps/mobile/src` or shared package sources. Run **Run Talos Dev** separately if you need a local desktop server to pair with.

Metro also picks up changes to mobile and shared sources generated by Talos overlay modules and `talos/files/` overrides. Restart after changing native code, dependencies, translations, the launcher or the watcher. The launcher reuses the installed app when the native fingerprint matches. To force a fresh build, remove the phone's UDID file in `~/Library/Caches/TalosDevIOS/`. Xcode writes its log to `.talos/ios/build.log`.

## Build from a committed revision

The tracked app sources follow upstream. Running them directly starts T3 Code. The Talos overlay rewrites files in place. For local builds, `prepare.cjs` checks for a clean checkout with no Git remotes. This example creates one from the current commit.

```sh
build=$(mktemp -d)
git clone --local --no-checkout . "$build"
cd "$build"
git sparse-checkout set --no-cone '/*' '!/.repos/'
git checkout --detach HEAD
git remote remove origin
mise exec -- pnpm install --frozen-lockfile
mise exec -- node talos/prepare.cjs
mise exec -- pnpm run build:desktop
```

The disposable checkout excludes uncommitted edits and later changes to the source worktree. The CLI launcher is `talos`. Linux and macOS run `talos`. Windows runs `talos.exe`. Each version keeps the original archive name as a hard link for older launchers. On macOS, the background service now runs `~/.talos/runtime/launcher/talos`. If you previously granted Full Disk Access to the old launcher, you may need to grant it again for the new path. Talos releases include the Talos installers. The upstream scripts in the source tree install T3 Code.

## Replaying stable upgrades

`node talos/replay.cjs` tests the Git index at the repository root. It includes staged changes and excludes unstaged edits. The replay uses a temporary index. It transplants the fork onto the oldest pinned release, merges five consecutive pins, checks the overlay at each release and compares the final tree with the staged fork. A failed step exits with the conflict paths or failed assertion. Releases before the fork existed simulate how the current fork would have merged.

Pull requests and pushes to `main` run the replay, workflow credential tests, import tests and `check:changed` on Linux. CI compares the PR merge against its base commit or a main push against the previous tip. Daily sync rotates `releases` when it pins a new stable release. CI runs the replay before building the candidate. Historical checks cover source transformations. Sync also checks translations, runs runtime tests and smoke tests the packaged Linux server on the newest candidate. GitHub runs workflows in `.github/workflows/`. The upstream copies in `talos/upstream-workflows/` are inactive.

## Windows tests

Pull requests and pushes to `main` run Windows compatibility tests alongside Linux CI. The release workflow also installs and launches the packaged desktop app on Windows.

In Actions, select **Talos Windows tests** and **Run workflow**. Choose a branch and leave both fields blank to repeat the compatibility tests. Enter a workspace such as `packages/shared` to run its Vitest suite. To narrow it down, set **files** to space-separated paths such as `src/path.test.ts src/cliRelease.test.ts`.

## Import T3 history

On the computer with your T3 Code history, finish active work in both apps. Quit T3 Code and stop any separate T3 Code or Talos servers. In Talos desktop, choose **Import from T3 Code** on Welcome or in **Settings → About**. Select **Import and restart** to confirm.

Talos backs up your profile under `~/.talos/before-t3-*/userdata`. It reads `~/.t3/userdata`, matches projects by workspace path and creates missing projects. It adds new threads and their referenced attachments. Talos keeps customized preferences and keyboard shortcuts. T3 fills missing settings and replaces values that match the current Talos defaults, even if you chose those defaults yourself. Each import compares the current values, so a previously imported preference that differs from the default also takes priority. Talos keeps custom shortcuts for the same command or the same key combination in the same context.

Talos keeps its credentials, provider accounts, browser profiles, identity, permissions, pairings and existing threads. The importer skips custom search URLs and machine-specific paths.

Talos adds missing default and project actions. It keeps existing actions when IDs match or when both the name and command match. Imported actions keep their IDs for keyboard shortcuts. Automatic runs on worktree creation and thread settlement start off. Review commands and preview URLs under **Settings → Projects → Actions** before running them. Commands and URLs are copied as written, including any secrets you put directly in them.

You can repeat the import. Talos skips threads it already has by ID, including any messages added to those threads later in T3. Continue each imported conversation in Talos. The confirmation shows the thread counts and backup location. If an attachment conflicts or validation fails, fix the reported problem and retry.

### Command line alternative

Use the Talos source checkout with its dependencies installed and the repository's Node version. Finish or cancel active runs, quit both apps and stop their background servers. Use your own trusted T3 data on the same machine. The importer expects a T3 userdata directory at SQLite migration 185 and either an existing Talos profile at the same migration or a new or empty Talos home.

```sh
node talos/import.cjs "$HOME/.t3/userdata" "$HOME/.talos"
```

The command stages the database, committed WAL entries and referenced attachments beside the destination. It publishes them together after validation. If it fails, fix the reported problem and repeat the command. Keep T3 installed until you have checked your history. The import retains existing workspace and worktree paths, so edits to those files affect both apps.

A new Talos profile generates its own host identity on startup. Pair devices and reconnect accounts there. Review imported schedules before enabling them. Imported workflows remain paused. Recreate webhook credentials and guest links as needed. New projects have auto-pull off and imported threads have PR watches off.

## Release Talos

Pushes to main run validation only. The Cloudflare Worker in `talos/sync` dispatches the same workflow as **Run workflow** on main at 05:23 UTC daily. Both paths require the repository variable `TALOS_UPSTREAM_SYNC=true`. A successful daily upstream sync advances main and creates a stable Talos tag in one atomic push. Syncs increment the patch number of the highest stable Talos tag, including manual tags.

To rotate the sync credential, create a fine-grained GitHub token for `rjschie/talos` with Actions read and write. In `talos/sync`, run `wrangler secret put GITHUB_TOKEN`. Run `wrangler deploy` after changing the Worker or its schedule. Check Worker logs for dispatch failures and GitHub Actions for sync results.

Pushing a new, higher `vX.Y.Z` tag on a first-parent commit of `main` triggers publication. Both annotated and lightweight tags work. Preview and nightly tags are ignored.

GitHub Actions validates the tag, builds the shared bundle and starts Xcode Cloud through a temporary branch. Apple signs and notarizes the Apple Silicon packages. GitHub verifies the Mac checksums, tests Windows and Linux, then publishes 16 files and SHA256SUMS. Windows packages are unsigned. The workflow reads `talos/release-notes/vX.Y.Z.md` from the tagged commit. Automatic sync releases keep the Talos downloads and version-specific notes first, then link to the upstream release and show its highlights in a collapsible section. The upstream commit list stays on the original release page. If upstream notes are unavailable, the link remains. Manual releases omit this section. The release does not deploy to a running VPS.

See [cloud releases](xcloud/README.md) for signing setup and retries.

## Build an internal TestFlight candidate

From a committed Talos checkout on an Apple Silicon Mac, sign in to the developer team in Xcode. Use the mise setup above and install CocoaPods with the Ruby xcodeproj gem. Set `TALOS_APPLE_TEAM_ID` to the signing team ID. Run `bash talos/testflight.sh 0.1.0 1` with the desired marketing version and a build number higher than the last one.

The script generates the production iOS project in a disposable checkout under Library/Caches. It archives the app and both extensions, exports an internal-only IPA and checks the distribution signatures, App Group, production push entitlement, versions, the signed update configuration and the embedded offline bundle. It does not upload, tag or publish. The App Store Connect record must use `com.rjschie.talos`. Use the printed build directory for [verification and upload](builder.md#upload-an-internal-testflight-build).

## Publish iOS updates

Only OTA-enabled internal TestFlight builds check [the Talos Worker](https://talos-ota.rjschie.workers.dev/ios). Build 5 and earlier need a TestFlight install. Launch once online to download a compatible update, then reopen the app. Launch never waits for the network. Offline, the client uses a cached working update or the embedded bundle.

Publishing a stable GitHub release runs **Talos iOS updates**. Linux exports the iOS app after applying the overlay, so imported shared code counts. The job compares the Hermes bundle, assets and manifest configuration with the current payload. It skips identical exports. A changed native fingerprint queues an internal TestFlight build instead. The signing job runs separately, without installing dependencies. Only the signed response, Hermes bytecode and images go to [talos-ota releases](https://github.com/rjschie/talos-ota/releases). Keep previous releases available for clients finishing downloads.

Package Talos dispatches the iOS workflow in `stable` mode after publishing. GitHub suppresses release events created with the workflow token. To retry, dispatch `stable` on main with the latest published tag. An active rollback pauses both automatic paths.

A native change starts [TalosIOSRelease](xcloud/README.md) on Xcode Cloud. Use `verify` on main to rehearse the archive and IPA checks without uploading. For a stable release, Xcode Cloud increments the build number and uploads an internal-only IPA. GitHub Actions waits for processing and adds the build to Talos Internal. After Apple reports internal testing, GitHub pairs the verified IPA runtime with the Linux fingerprint and digest in `baseline.json` on the `talos-ios-state` branch. Only the release job changes this file. The Worker targets one active iOS runtime.

If the job fails, inspect both logs and check TestFlight before retrying. A failed handoff can leave a valid build in TestFlight. Recover its runtime and build number from the draft's `ios.json` and its Linux fingerprint and digest from the Actions artifact `native-request`. Confirm the commit and testing group before updating the state branch. Never reuse an uploaded build number.

For manual recovery, use the same committed revision on main for both steps. Run the TestFlight script above and the workflow in `check` mode. Check the marketing version in the state branch first. Linux and macOS can produce different Expo fingerprints. Pair them only after verifying the IPA for that revision. Keep these fields in the state file.

- `version` is the iOS marketing version. Record the build number in `build` and the source commit in `sha`.
- `runtime` is the verified IPA fingerprint, also in the saved build's runtime.json under `hash`.
- `linux` and `digest` are the Linux fingerprint and payload digest in the check summary.

When changing versions, pause automatic publication by clearing the Linux fingerprint until the new binary is ready. Other builds retain their last working update.

Run the workflow on main with `publish` to retry a release. Use `rollback` to sign a fresh return to the embedded app. Allow a minute for the Worker cache, then reopen online twice. Offline clients keep their cached version until they connect. Automatic publishing pauses after rollback. Use `republish` with a known good first-parent SHA to resume, even for identical content. Every publication still requires the matching Linux fingerprint. Never promote an older manifest by changing the latest tag. The client compares timestamps.

The GitHub environment `talos-ota` allows main and stable release tags. Store the private PEM as `TALOS_OTA_KEY` and a fine-grained token with Contents write access only to `rjschie/talos-ota` as `TALOS_OTA_TOKEN`. Keep an encrypted backup of the key outside Git. Replacing the trusted certificate requires a new TestFlight build and Worker deployment. In `talos/ota`, run `node check.mjs` before `wrangler deploy`. The Worker needs only the public certificate.

## Private iPhone notifications

Each paired host sends its own alerts. The Worker accepts only hosts with a private key in its allowlist. A host with that key can send generic alerts to any Talos production device token it knows. Never ship a host key in a release.

1. In `talos/push`, run `node check.mjs`. Set the Worker secrets with `wrangler secret put`. Use `APNS_TEAM_ID`, `APNS_KEY_ID`, and `APNS_PRIVATE_KEY` for the production Apple push key in PEM format. The topic must match the iOS bundle ID.
2. Generate a separate 32-byte random hex string for each host. Set `HOST_KEYS` to the JSON array of approved strings. Use `wrangler deploy`. To revoke a host, remove its entry from the array and update the secret.
3. On each host, create `userdata/secrets/talos-push.bin` in its private Talos home with owner-only permissions. Put the Worker's HTTPS URL ending in `/v1/push` on line one and that host's key on line two. Keep this file out of backups shared with other hosts.
4. Pair the TestFlight app directly over Tailscale. In Settings, open Notifications and enable the host. Allow iOS alerts. Lock the phone and finish a turn on that host. Tap the alert to check it opens the original thread. Turn off that host and repeat to verify silence.

Registration needs a connected, key-bound session with thread read access. Turning off alerts removes its token. Revoking the session stops delivery. The Worker forwards a generic alert with environment and thread IDs to Apple. It stores no registration list. Alerts expire after five minutes. Delivery failures appear in host logs and leave the thread intact.

## Prepare a manual release

The [release skill](../.agents/skills/release/SKILL.md) accepts `$release patch`, `$release minor` or `$release major`. It reviews the history and drafts release notes for approval.

`node talos/tag.cjs patch` previews a patch release and prints the coverage file path. The script checks that `main` matches the fork, the previous stable tag exists locally and the checkout is clean. `node talos/tag.cjs patch review` also accepts unstaged changes to the proposed release notes. Neither command publishes anything.

`node talos/tag.cjs patch publish APPROVED_DIGEST` pushes one annotated tag to the fork. It checks the review digest and the CI result for the current commit on `main`.
