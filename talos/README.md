# How the Talos fork works

Talos tracks stable releases of [T3 Code](https://github.com/pingdotgg/t3code). We keep the upstream app and package sources close to the originals so we can take updates without maintaining a second copy of each app.

The code in this directory turns an upstream checkout into Talos. [prepare.cjs](prepare.cjs) applies the [overlay](overlay.cjs) in a disposable build directory. Small changes patch the upstream source. Larger additions live in [files/](files/) and the overlay wires them into the app. If a patch depends on a particular piece of upstream code, assert that it still exists so a change upstream fails the build visibly.

[upstream](upstream) pins the integrated tag and commit. We keep inherited workflows in [upstream-workflows/](upstream-workflows/) so GitHub only runs workflows we enable for Talos. Before an upgrade lands, [replay.cjs](replay.cjs) checks the fork against the last five stable upgrades.

See [Contributing](../CONTRIBUTING.md) to run Talos and test changes.
