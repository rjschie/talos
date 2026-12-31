const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { apply, roots } = require("./overlay.cjs");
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
    assert.ok(original, app + ": cannot match translation " + JSON.stringify(value));
    return [key, original];
  });
  for (const [file, messages] of before) {
    if (file === "en.json") continue;
    const next = {};
    for (const [key, original] of remap) {
      assert.ok(Object.hasOwn(messages, original), file + ": missing " + original);
      next[key] = messages[original];
    }
    fs.writeFileSync(path.join(dir, file), JSON.stringify(next, null, 2) + "\n");
  }
  console.log(app + ": " + remap.length + " messages in " + before.size + " locales");
}

const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }).trimEnd();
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
} else if (mode === "--mobile") {
  catalogs("mobile");
} else if (mode !== "--packaging") {
  for (const app of mode === "--desktop" ? ["desktop", "web"] : ["desktop", "mobile", "web"]) {
    catalogs(app);
  }
}
