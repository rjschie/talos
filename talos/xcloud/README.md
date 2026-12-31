# Cloud releases

Both workflows use mise to install Node and pnpm from the root `mise.lock`. When `engines.node` or `packageManager` changes in `package.json`, run `mise lock --platform macos-arm64` at the repository root. Review the download URLs and checksums, then commit the updated lockfile with the version change.

Push a new stable vX.Y.Z tag on a first-parent main commit. Package Talos runs for the tag. The sync workflow dispatches it explicitly because pushes with GitHub's workflow token do not start other workflows.

Keep TalosMacRelease configured for branch changes with prefix `talos-cloud-mac-` only. Restrict push access to trusted release maintainers. Disable pull request builds. Select `talos/xcloud/Talos.xcodeproj`, the TalosMac scheme and Build for any Mac. Both schemes use the same post-build hook. Maintain the redacted variables `TALOS_P12_BASE64`, `TALOS_P12_PASSWORD`, `TALOS_NOTARY_BASE64`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`, and `GITHUB_RELEASE_TOKEN` with Contents write on rjschie/talos. The previous name `TALOS_DRAFT_TOKEN` works until rotation.

For a rehearsal, run `bash talos/xcloud/trial.sh` from the current tip of `origin/main`. Version 0.0.0 only verifies the packages. Never publish a temporary draft.

For a failed release, inspect the corresponding Xcode build and Actions logs. Re-run all jobs on the tag to get a fresh temporary branch and draft. A successful run removes its temporary branch and draft. After a failed run stops, discard its unpublished talos-cloud-mac draft and matching temporary branch. Never move the stable tag. An already published latest tag is a no-op.

## iOS

Use the TalosIOSRelease workflow with branch changes restricted to the prefix `talos-cloud-ios-`. Disable tag and pull request triggers. Select `talos/xcloud/Talos.xcodeproj`, the TalosIOS scheme and Build for any iOS device. The small framework starts the post-build script. The script generates the Expo workspace in a disposable checkout, archives Talos and both extensions, and checks the signed IPA before any upload.

Set the GitHub repository variable `TALOS_APPLE_TEAM_ID`. The Xcode Cloud workflow uses the redacted `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`, `TALOS_NOTARY_BASE64` and `GITHUB_RELEASE_TOKEN` variables. The Apple API key needs read access to provisioning profiles and internal TestFlight access. Store the Apple Distribution identity and its password in the redacted variables `TALOS_IOS_P12_BASE64` and `TALOS_IOS_P12_PASSWORD`. Use the App Store Connect distribution profiles named `Talos Cloud <bundle-id>` for com.rjschie.talos and its .sharing and .widgets extensions. Renew all three profiles when rotating the certificate. The post-build script preserves the generated entitlements before Xcode signs the IPA with the distribution identity. The GitHub token needs Contents write for the temporary draft. No Mac signing certificate is required.

Keep the GitHub environment `talos-signing` restricted to main. Its `APPLE_API_KEY_BASE64` (base64 P8), `APPLE_API_KEY_ID` and `APPLE_API_ISSUER` need access to Talos Internal. GitHub checks access before requesting a release build. After upload, GitHub waits for processing and assigns the build to Talos Internal before updating the OTA baseline.

Native TestFlight builds use the stable tag as their marketing version. Compatible OTA updates keep the installed version. For manual recovery, run the iOS workflow in `check` mode with the stable tag to calculate the Linux fingerprint and digest for that version. A check without a tag uses the current baseline version.

Run Talos iOS updates on main in `verify` mode to rehearse. The `ship` branch only comes from a stable release with a changed fingerprint. Never publish the temporary draft. GitHub removes the branch and draft after reading the result. After a failed run, check TestFlight before retrying. Apple may already have the build.

Recover the runtime and build number from the draft's `ios.json` and the Linux fingerprint and digest from the `native-request` artifact. Verify the commit and testing group before updating `baseline.json` on `talos-ios-state`. Never reuse an uploaded build number.

For an OTA rollback, run `rollback` to return clients to the embedded app. This pauses automatic updates. Use `republish` with a known good first-parent commit to resume.
