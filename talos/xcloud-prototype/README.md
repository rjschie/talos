# Cloud releases

Push a new stable vX.Y.Z tag on a first-parent main commit. Package Talos runs for the tag. The sync workflow dispatches it explicitly because pushes with GitHub's workflow token do not start other workflows.

Keep TalosMacPrototype configured for branch changes with prefix `talos-cloud-mac-` only. Restrict push access to trusted release maintainers. Disable pull request builds. The shared framework scheme runs the post-build hook. Maintain the redacted variables `TALOS_P12_BASE64`, `TALOS_P12_PASSWORD`, `TALOS_NOTARY_BASE64`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`, and `GITHUB_RELEASE_TOKEN` with Contents write on rjschie/talos. The previous name `TALOS_DRAFT_TOKEN` works until rotation.

For a rehearsal, run `bash talos/xcloud-prototype/trial.sh` on the pushed talos/xcloud-prototype branch. Version 0.0.0 only verifies the packages. Never publish a temporary draft.

For a failed release, inspect the corresponding Xcode build and Actions logs. Re-run all jobs on the tag to get a fresh temporary branch and draft. A successful run removes its temporary branch and draft. After a failed run stops, discard its unpublished talos-cloud-mac draft and matching temporary branch. Never move the stable tag. An already published latest tag is a no-op.
