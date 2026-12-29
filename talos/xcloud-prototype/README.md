# Talos Mac release prototype

This branch tests whether Xcode Cloud can package our Apple Silicon Electron app and CLI. The shared TalosMac framework scheme gives Xcode an archive target. The framework stays out of the release. Only the post-build hook packages Talos. A local Xcode archive alone does not run that hook.

## Hosted trial

1. Connect the fork to Xcode Cloud. Select TalosMac.xcodeproj and the shared TalosMac scheme. Use an Apple Silicon environment with Xcode 27 and one macOS Build action. Name the workflow `TalosMacPrototype`. Run manually on the trusted `talos/xcloud-prototype` branch only. Disable pull request triggers before adding secrets.
2. Set secret variables `TALOS_P12_BASE64` and `TALOS_P12_PASSWORD` for the Developer ID Application certificate and private key. The first run signs version 0.0.0 and prints six hashes. No upload. This checks tool installation, keychain access and packaging on Apple's machine.
3. To test notarization, add `APPLE_API_KEY_ID`, `APPLE_API_ISSUER` and secret `TALOS_NOTARY_BASE64` containing the App Store Connect P8. The hook also checks Gatekeeper and opens the installed app. Verify that Xcode Cloud allows mounting and launching the DMG before relying on this step.
4. Set the secret `GITHUB_RELEASE_TOKEN` with Contents write access to rjschie/talos. Existing workflows can keep `TALOS_DRAFT_TOKEN` until rotation.
5. On the configured builder Mac, run `bash talos/xcloud-prototype/trial.sh` at the pushed prototype commit. It uses the local App Store Connect helper and GitHub CLI. Keep the branch fixed until Xcode starts. Alternatively dispatch Package Talos on that branch with version 0.0.0 and the full commit SHA, then start TalosMacPrototype manually after the xcloud job succeeds.

Linux builds the shared bundle. The xcloud job copies the Actions archive into an unpublished draft named `xcloud-prototype-<commit>`. The Mac verifies the digest and source run before extracting, then uploads six tested files. Never publish that draft. Delete it after verification or before repeating the trial for the same commit. For an Apple-only retry the draft must contain just the original bundle and the Actions artifact must still be available.

The live publisher remains separate. The prototype never attaches files to a stable release.
