# Local iOS builds and push checks

The [cloud workflows](xcloud/README.md) publish releases. Use these steps only for a manual TestFlight upload.

## Local signing

Sign in to the developer team in Xcode. For uploads, store the App Store Connect API key ID and issuer in `~/Library/Application Support/TalosRelease/signing.json`. Keep the file private. If it already exists, reuse it.

```sh
umask 077
dir="$HOME/Library/Application Support/TalosRelease"
mkdir -p "$dir"
if [[ ! -e "$dir/signing.json" ]]; then
  printf '%s\n' '{"id":"KEY_ID","issuer":"ISSUER_ID"}' > "$dir/signing.json"
fi
```

Replace the placeholders with the key ID and issuer ID. In Keychain Access, create a password item named `talos-notary` with the key ID as the account and the base64-encoded P8 as the password.

## Upload an internal TestFlight build

Install CocoaPods and the Ruby xcodeproj gem. Check that the team owns `com.rjschie.talos`, `com.rjschie.talos.sharing`, and `com.rjschie.talos.widgets`. All three need `group.com.rjschie.talos`. Enable push notifications on the main app. Check the App Store Connect app record uses the main bundle ID.

Each verified archive and IPA stays in `TalosRelease/ios/build<number>`. Preserve the matching dSYMs before deleting a build.

Export `TALOS_APPLE_TEAM_ID` and run `bash talos/testflight.sh <version> <build-number>` from the committed revision. Choose a build number higher than the last upload. Set `out` to the printed directory. Use the version and build number you passed to the build script.

```sh
out="$HOME/Library/Application Support/TalosRelease/ios/build3"
bash talos/export-ios.sh "$out" 0.1.0 3 --verify
```

To send that IPA to Apple, run the following command. It repeats the local checks, validates with Apple, then uploads the same copy. The script deletes its temporary key on exit.

```sh
bash talos/export-ios.sh "$out" 0.1.0 3 --upload
```

In App Store Connect, open Talos under TestFlight. Wait for processing to finish. Confirm the version and build number, review the internal group's members, and add the build to that group if needed.

## Check push delivery

In `talos/push`, run `node check.mjs`. Set the Worker secrets `APNS_TEAM_ID`, `APNS_KEY_ID` and `APNS_PRIVATE_KEY` with `wrangler secret put`. Use the production Apple push key in PEM format for `com.rjschie.talos`.

### Invited iPhones

Keep the current Worker and its `HOST_KEYS` secret. Deploy the site Worker in `talos/site` for the invite page. Set a separate 32-byte random hex secret named `TALOS_PUSH_ADMIN` on the push Worker and in the maintainer's CLI environment. Deploy the push Worker with its SQLite Durable Object migration and `push.talos-ai.app` route. Update the hosts before publishing the iPhone OTA.

Run these commands from the repository root.

```sh
node talos/push/invite.mjs create
node talos/push/invite.mjs list
node talos/push/invite.mjs revoke <id>
```

For a local iPhone build, run `bash talos/run-dev-ios.sh` and use `node talos/push/invite.mjs create --dev`. Redeem that invite in Talos Dev. The Worker routes these devices to Apple's sandbox with the `com.rjschie.talos.dev` topic. Set the Worker secrets `APNS_SANDBOX_KEY_ID` and `APNS_SANDBOX_PRIVATE_KEY` using a sandbox APNs key for this app on the same Apple team. Regular invites and manually configured hosts stay on production APNs.

Share the printed link privately. Record its ID for revocation. The recipient pastes the link or code in Settings → Notifications on one iPhone. An unused code expires in seven days. Revoking its ID removes the phone and all its machine permissions. Issue a new invite for a replacement phone.

The Worker stores the APNs token, hashed credentials, enabled environment IDs and usage counters. Hosts get a send credential scoped to that phone and environment. Alerts include routing IDs. Show thread titles is off by default. When enabled, the host sends the title and event type through Cloudflare and Apple. The Worker does not store titles. Invitations allow up to 32 machines per phone, 10 alerts per machine per minute, 30 per phone per minute and 5,000 total per UTC day. These limits apply to invited delivery only.

### Manually configured hosts

Give each host a separate 32-byte random hex key. Set `HOST_KEYS` to the JSON array of approved keys and run `wrangler deploy`. Removing a key revokes that host. On each host, store the Worker HTTPS URL and its key on separate lines in the owner-only file below. Keep keys out of builds and backups.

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
