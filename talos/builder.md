# Restore the Mac builder

Use one Apple Silicon Mac at a time. The login agent can publish a release as soon as it starts. Before replacing a working Mac, let any build finish and unload the old agent.

```sh
launchctl bootout "gui/$(id -u)/com.rjschie.talos.builder"
```

Move the old plist out of `~/Library/LaunchAgents` before the next login. Keep the old Mac's encrypted backup until the replacement signs a release.

## Recover the signing material

Use an encrypted backup or your team's credential vault. Keep these items outside Git.

- Restore the Developer ID Application certificate **and its private key** into the login keychain. The builder expects exactly one valid Developer ID Application identity.
- Recover the App Store Connect team API key in P8 format, its key ID, and its issuer ID. If the P8 is lost, create a replacement and retire the old key after testing.
- Restore access to the GitHub account that can dispatch workflows, download artifacts, and publish releases in `rjschie/talos`. For iOS, sign in to the Apple Developer team in Xcode.
- Keep the APNs signing key, Cloudflare access, and individual push host keys separately. The Mac release agent doesn't need them.

You can discard the bare clone, installed scripts, logs, and verification builds once you've saved any archives and debug symbols you need. The installer recreates the clone and scripts. The `completed` file records the last published tag and commit. Recover it only from a successful build, or reconstruct it below.

## Prepare a fresh Mac

1. Install Xcode, select it with `sudo xcode-select --switch /Applications/Xcode.app`, and finish first launch. Install Homebrew and rustup. Run `brew install gh jq pnpm` and `rustup toolchain install 1.95.0`. Run `gh auth login --hostname github.com`.
2. Clone the full history. Run the remaining commands from the repository root in the same shell.

```sh
git clone --branch main --no-tags https://github.com/rjschie/talos.git
cd talos
umask 077
builder="$HOME/Library/Application Support/TalosBuilder"
mkdir -p "$builder/node"
jq -r '.engines.node, .packageManager' package.json
```

3. Download the matching macOS arm64 tarball from [Node.js](https://nodejs.org/dist/). Verify its SHA-256 against the release checksums before extracting it.

```sh
version=$(jq -r .engines.node package.json)
tar -xzf "$HOME/Downloads/node-v$version-darwin-arm64.tar.gz" -C "$builder/node" --strip-components=1
export PATH="$builder/node/bin:$HOME/.cargo/bin:/opt/homebrew/bin:$PATH"
node --version
pnpm --version
```

4. Replace the placeholders below with the API key metadata. In Keychain Access, create a password item in the login keychain named `talos-notary`. Use the key ID as the account. Paste the base64 text of the P8 as the password, then clear the clipboard. Avoid clipboard managers during this step.

```sh
printf '%s\n' '{"id":"KEY_ID","issuer":"ISSUER_ID"}' > "$builder/signing.json"
base64 -i /secure/path/AuthKey_KEY_ID.p8 | pbcopy
# After saving the password in Keychain Access
pbcopy </dev/null
```

5. Check the toolchain and Keychain entry without launching the publisher. This checks presence and versions. It doesn't sign a binary or test Apple's acceptance of the key.

```sh
bash talos/install-mac-agent.sh --check
node talos/replay.cjs
```

## Resume releases

Compare the highest stable tag with GitHub's latest published release.

```sh
bash talos/latest-tag.sh
gh release view -R rjschie/talos --json tagName,isDraft,isPrerelease
gh release download -R rjschie/talos --pattern BUILD.txt --output -
```

If the stable release is public and its tag and BUILD.txt commit match the first command, save that exact line as `$builder/completed` using `printf '%s\n' 'vX.Y.Z FULL_COMMIT_SHA' > "$builder/completed"`. A missing or different marker tells the agent to build the highest stable tag. Leave it missing only if you intend to publish that tag or no stable tag exists.

When ready to publish, install the agent. It runs at login and every 15 minutes while the Mac is awake.

```sh
bash talos/install-mac-agent.sh
launchctl print "gui/$(id -u)/com.rjschie.talos.builder"
tail -n 30 "$builder/agent.log"
```

After GitHub marks the release as latest, the publisher checks copies in `TalosBuilder/verification` and rehearsal folders for that version. It removes a file only when its name and SHA-256 match an uploaded GitHub asset. It keeps logs, different builds, and iOS archives.

A successful run exits with status 0. An idle agent can show as stopped. After the next release, compare `cat "$builder/completed"` with `bash talos/latest-tag.sh`. To refresh installed scripts, wait for any build to finish, unload the agent, and rerun the installer from an updated main checkout.

## Upload an internal TestFlight build

Install CocoaPods and the Ruby xcodeproj gem. Check that the team owns `com.rjschie.talos`, `com.rjschie.talos.sharing`, and `com.rjschie.talos.widgets`. All three need `group.com.rjschie.talos`. Enable push notifications on the main app. Check the App Store Connect app record uses the main bundle ID.

The builder keeps the latest verified archive and IPA in `TalosBuilder/ios/build<number>`. After local verification, it deletes older Talos archives and export folders, even before upload. Copy any older debug symbols you need elsewhere before starting a new build.

Export `TALOS_APPLE_TEAM_ID` and [build a candidate](README.md#build-an-internal-testflight-candidate). Set `out` to the printed directory. Use the version and build number you passed to the build script.

```sh
out="$HOME/Library/Application Support/TalosBuilder/ios/build3"
bash talos/export-ios.sh "$out" 0.1.0 3 --verify
```

To send that IPA to Apple, run the following command. It repeats the local checks, validates with Apple, then uploads the same copy. The script deletes its temporary key on exit.

```sh
bash talos/export-ios.sh "$out" 0.1.0 3 --upload
```

In App Store Connect, open Talos under TestFlight. Wait for processing to finish. Confirm the version and build number, review the internal group's members, and add the build to that group if needed.

## Check push delivery

Follow [private iPhone notifications](README.md#private-iphone-notifications) to restore a Worker or provision a host. Transfer each host's own secret through a secure channel. Preserve the other hosts' entries when replacing HOST_KEYS.

To check a provisioned Mac without sending an alert, run this in Bash. Confirm the URL in the first line belongs to your Worker before sending the key. The Worker rejects an unknown key with 401. A valid key reaches payload validation and returns 400 for an empty object.

```bash
config="$HOME/.talos/userdata/secrets/talos-push.bin"
url=$(head -n 1 "$config")
printf '%s\n' "$url"
```

```bash
curl -q --proto '=https' -sS -o /dev/null -w '%{http_code}\n' -d '{}' "$url"
sed -n '2s/^/Authorization: Bearer /p' "$config" |
  curl -q --proto '=https' -sS -o /dev/null -w '%{http_code}\n' -H @- -d '{}' "$url"
```

Restart the host when idle. Confirm a paired phone still receives a real turn notification and opens the correct thread.
