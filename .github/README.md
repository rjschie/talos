# Talos

Talos is a desktop app for coding agents. Run agents on your computer and follow their work from another device over Tailscale.

Talos is an independent fork of [T3 Code](https://github.com/pingdotgg/t3code), unaffiliated with T3 Tools, Inc. The two apps can run side by side. Talos uses its own profile in `~/.talos`, device pairings, and update feed.

## Install Talos

Find published builds and checksums on [Talos Releases](https://github.com/rjschie/talos/releases).

| System                 | Desktop download           |
| ---------------------- | -------------------------- |
| macOS on Apple silicon | Signed and notarized DMG   |
| Windows x64            | Unsigned EXE installer     |
| Linux x64              | AppImage or Debian package |

For the `talos` command, use `install.sh` or `install.ps1` from a Talos release. Server builds support Apple silicon, Windows x64, and Linux x64 and ARM64. The upstream install commands install T3 Code.

The iPhone app is in private TestFlight testing.

## Bring your history over

Choose **Import from T3 Code** on the welcome screen or in **Settings → About**. Talos backs up your current local profile and replaces its history with a copy of your T3 Code projects, threads, and referenced attachments. Imported automations start paused. You'll need to pair devices again.

Read the [import instructions](../talos/README.md#import-t3-history-once) before starting. For local builds, follow [Building Talos](../talos/README.md).

## License

The source code is available under the [MIT license](../LICENSE). The [upstream trademark policy](../TRADEMARK.md) applies to inherited assets.
