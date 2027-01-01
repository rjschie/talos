# How the Talos fork works

Talos tracks stable releases of [T3 Code](https://github.com/pingdotgg/t3code). We keep the upstream app and package sources close to the originals so we can take updates without maintaining a second copy of each app.

The code in this directory turns an upstream checkout into Talos. [prepare.cjs](prepare.cjs) applies the [overlay](overlay.cjs) in a disposable build directory. Small changes patch the upstream source. Larger additions live in [files/](files/) and the overlay wires them into the app. If a patch depends on a particular piece of upstream code, assert that it still exists so a change upstream fails the build visibly.

[upstream](upstream) pins the integrated tag and commit. We keep inherited workflows in [upstream-workflows/](upstream-workflows/) so GitHub only runs workflows we enable for Talos. Before an upgrade lands, [replay.cjs](replay.cjs) checks the fork against the last five stable upgrades.

See [Contributing](../CONTRIBUTING.md) to run Talos and test changes.

## Mac development notifications

Talos Dev worktrees share the `com.rjschie.talos.dev` notification permission. Each keeps its own Dock name, profile and server. The launcher uses the first valid Apple Development signing identity in your keychain. Without one it signs ad hoc, and macOS may reject notifications.

Run one Dev build at a time when testing notification clicks or deep links. With several running, macOS can send a click to another worktree.
