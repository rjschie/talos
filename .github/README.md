# Talos

Talos runs coding agents on your computer. Work on a project from the desktop, then follow the same conversation and review changes from another device over Tailscale.

[Download Talos](https://github.com/rjschie/talos/releases/latest) for macOS on Apple silicon, Windows x64 or Linux x64. The Windows installer is unsigned. The iPhone app is in private TestFlight testing.

For a headless server, use `install.sh` or `install.ps1` from the release. Linux servers also support ARM64.

## Moving from T3 Code

Talos is an unofficial fork of [T3 Code](https://github.com/pingdotgg/t3code) with no affiliation to T3 Tools, Inc. You can run both apps side by side. Talos keeps its data in `~/.talos` and has its own device pairings and updates.

Finish active runs and quit T3 Code. In Talos, choose **Import from T3 Code** on the welcome screen or in **Settings → About**. Talos backs up your profile and adds missing threads and attachments. Review imported project actions before running them. Imported schedules start paused.

[Contribute](../CONTRIBUTING.md) · [Report a vulnerability](../SECURITY.md) · [MIT license](../LICENSE) · [Upstream trademarks](../TRADEMARK.md)
