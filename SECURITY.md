# Talos security boundaries

[Report a vulnerability in GitHub Issues](https://github.com/rjschie/talos/issues/new?template=security.yml). Reports are public. Include the Talos version, platform, access required and what the affected user or device could do. Use a minimal example with test data. Omit credentials, pairing links, private logs and working exploits.

A Talos server runs as the operating system user who started it. Full access lets a paired device run shell commands as that user. Grant it only to devices you trust.

For access control reports, describe which permission should have stopped the action. Examples include a revoked session that still works, a guest link that exposes another thread, or a preview that can run commands on the host.
