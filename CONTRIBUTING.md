# Contributing to Talos

## Run locally on macOS

Install [mise](https://mise.jdx.dev/), review [mise.toml](mise.toml), then run these commands from the repository root.

```sh
mise trust
mise install
mise exec -- pnpm install --frozen-lockfile
bash talos/run-dev.sh
```

Use `bash talos/run-dev.sh --web` for browser development. Desktop and web share a build directory and profile, so run one at a time. Each worktree keeps its own Dev data under `.talos/dev/profile`. Removing the worktree deletes that data.

## Where to make changes

Keep fork changes in [talos/](talos/README.md). The launcher applies them to a snapshot of your working tree in `.talos/dev/build`. Edits there disappear on the next launch. Edit the original sources instead. Restart after changing dependencies, translations or build scripts.

## One problem per PR

Explain how to reproduce the problem and how you verified the fix. Include before and after captures for UI changes. Check the other clients when you change shared behavior.

Run focused tests with `pnpm exec vp test run <files>`. Before pushing, run `pnpm exec vp run check:changed`. For overlay changes, stage the files first and run `node talos/replay.cjs`. Replay reads the Git index and ignores unstaged edits.

[Report security issues](SECURITY.md) separately.
