const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { apply, roots, sources, transform } = require("./overlay.cjs");
const assert = require("node:assert/strict");

function catalogs(app) {
  const cwd = path.resolve("apps", app);
  const dir = path.join(cwd, "src/i18n/translations");
  const load = (file) => JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
  const before = new Map(
    fs
      .readdirSync(dir)
      .filter((file) => file.endsWith(".json"))
      .map((file) => [file, load(file)]),
  );
  const keys = new Map(
    Object.entries(before.get("en.json")).map(([key, value]) => [JSON.stringify(value), key]),
  );
  execFileSync("vp", ["run", "i18n:generate"], { cwd, stdio: "inherit" });
  const remap = Object.entries(load("en.json")).map(([key, value]) => {
    const original = keys.get(JSON.stringify(value));
    if (!original && require("./notifications/messages.cjs")("en", value))
      return [key, null, value];
    assert.ok(original, app + ": cannot match translation " + JSON.stringify(value));
    return [key, original];
  });
  for (const [file, messages] of before) {
    if (file === "en.json") continue;
    const next = {};
    for (const [key, original, extra] of remap) {
      if (extra) {
        next[key] = require("./notifications/messages.cjs")(path.basename(file, ".json"), extra);
        assert.ok(next[key], file + ": missing " + extra);
        continue;
      }
      assert.ok(Object.hasOwn(messages, original), file + ": missing " + original);
      next[key] = messages[original];
    }
    fs.writeFileSync(path.join(dir, file), JSON.stringify(next, null, 2) + "\n");
  }
  console.log(app + ": " + remap.length + " messages in " + before.size + " locales");
}

const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }).trimEnd();
// Only ordinary source edits can use the same file transform as live reload.
// Translations, generated assets and changes to the overlay need full preparation.
if (process.argv[2] === "--incremental") {
  assert.ok(fs.existsSync(".talos-dev") && git("remote") === "");
  const files = new Set(fs.readFileSync(process.argv[3], "utf8").split("\0").filter(Boolean));
  for (const file of files) {
    if (
      !/^(apps\/(desktop|web|server)|packages\/[^/]+)\/src\//.test(file) ||
      /\/(i18n|vendor|deps|generated|third-party-licenses)\/|t3WordmarkPath|wrapped\.ts|AnnotationStyles.generated/.test(
        file,
      ) ||
      fs.existsSync("talos/files/" + file) ||
      fs.existsSync("talos/files/" + file + ".template")
    )
      process.exit(1);
  }
  if (files.size) {
    const tracked = new Set(git("ls-files", "-z").split("\0"));
    for (const file of files) {
      if (tracked.has(file)) continue;
      if (fs.existsSync(file)) {
        if (!fs.lstatSync(file).isFile() || fs.realpathSync(file) !== path.resolve(file))
          process.exit(1);
        fs.unlinkSync(file);
      }
      files.delete(file);
    }
    if (!files.size) process.exit(0);
    const input = [...files].join("\0") + "\0";
    const result = require("node:child_process").spawnSync(
      "git",
      ["checkout-index", "-fz", "--stdin"],
      { input },
    );
    if (result.status !== 0) process.exit(1);
    for (const file of files) {
      if (!sources.test(file) || !fs.lstatSync(file).isFile()) continue;
      const original = fs.readFileSync(file, "utf8");
      const updated = transform(file, original);
      if (original !== updated) fs.writeFileSync(file, updated);
    }
  }
  process.exit(0);
}
assert.equal(git("rev-parse", "--show-prefix"), "");
assert.equal(
  git("status", "--porcelain", "--untracked-files=no"),
  "",
  "Use a clean disposable checkout",
);
assert.ok(
  process.env.GITHUB_ACTIONS === "true" || git("remote") === "",
  "Refusing to change a connected checkout",
);
// The disposable Dev snapshot has no tags. Read them from its source checkout.
const [upstream] = fs.readFileSync("talos/upstream", "utf8").split(" ");
const source = fs.existsSync(".talos-dev") ? "../../.." : ".";
const tag =
  git("-C", source, "tag", "--merged", "HEAD", "--sort=-version:refname")
    .split("\n")
    .find((name) => /^v\d+\.\d+\.\d+$/.test(name)) ?? upstream;
assert.match(tag, /^v\d+\.\d+\.\d+$/);
execFileSync(process.execPath, [".github/scripts/set-release-version.cjs", tag.slice(1)]);
apply(process.cwd(), git("ls-files", "-z", "--", ...roots).split("\0"));
const mode = process.argv[2];
assert.ok([undefined, "--web", "--desktop", "--mobile", "--packaging"].includes(mode));
if (mode === "--web") {
  assert.ok(fs.existsSync(".talos-dev"));
  // Browser checks can run without the optional Rust process monitor.
  const runner = "scripts/dev-runner.ts";
  const source = fs.readFileSync(runner, "utf8");
  const guard =
    /input.mode !== "dev:web"(?=\) \{\s+const crate = path.join\(repoRoot, "native\/resource-monitor")/;
  assert.match(source, guard);
  fs.writeFileSync(
    runner,
    source.replace(guard, 'input.mode !== "dev:web" && input.mode !== "dev"'),
  );
  catalogs("web");
} else if (mode === "--desktop" && fs.existsSync(".talos-dev")) {
  // The snapshot tree includes local edits, overlay code, GT config and the lockfile.
  const key = tag + "-" + git("rev-parse", "HEAD^{tree}");
  const cache = "node_modules/.cache/talos-catalogs";
  const marker = path.join(cache, key);
  const reuse = fs.existsSync(marker);
  if (!reuse) fs.rmSync(cache, { recursive: true, force: true });
  for (const app of ["desktop", "web"]) {
    const dir = path.join("apps", app, "src/i18n/translations");
    const saved = path.join(cache, app);
    if (reuse) fs.cpSync(saved, dir, { recursive: true });
    else {
      catalogs(app);
      fs.cpSync(dir, saved, { recursive: true });
    }
  }
  if (!reuse) fs.writeFileSync(marker, "");
} else if (mode === "--mobile") {
  catalogs("mobile");
} else if (mode !== "--packaging") {
  for (const app of mode === "--desktop" ? ["desktop", "web"] : ["desktop", "mobile", "web"]) {
    catalogs(app);
  }
}
