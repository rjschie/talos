const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { transform, sources } = require("./overlay.cjs");

const root = process.argv[2];
if (!root || !fs.existsSync(".talos-dev") || fs.realpathSync(root) === process.cwd()) {
  throw new Error("Run via a Talos Dev launcher in a disposable Dev copy");
}
const dirs = [
  ...(process.argv[3] === "ios"
    ? ["apps/mobile/src"]
    : ["apps/web/src", "apps/desktop/src", "apps/server/src"]),
  ...fs.readdirSync(path.join(root, "packages")).map((name) => "packages/" + name + "/src"),
].filter((dir) => fs.existsSync(path.join(root, dir)));
const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 })
    .split("\0")
    .filter(Boolean);

function sync(file) {
  const src = path.join(root, file);
  if (!dirs.some((dir) => file.startsWith(dir + "/"))) return;
  if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) return;
  if (!fs.existsSync(src)) {
    if (fs.lstatSync(file, { throwIfNoEntry: false })?.isFile()) fs.unlinkSync(file);
    return;
  }
  if (!fs.lstatSync(src).isFile() || fs.realpathSync(src) !== src) return;
  if (fs.existsSync("talos/files/" + file) || fs.existsSync("talos/files/" + file + ".template"))
    return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.realpathSync(path.dirname(file)) !== path.resolve(path.dirname(file))) return;
  if (sources.test(file)) fs.writeFileSync(file, transform(file, fs.readFileSync(src, "utf8")));
  else fs.copyFileSync(src, file);
}

const pending = new Set();
let timer;
for (const dir of dirs) {
  fs.watch(path.join(root, dir), { recursive: true }, (_, name) => {
    if (!name) return;
    pending.add(path.join(dir, name));
    clearTimeout(timer);
    timer = setTimeout(() => {
      const paths = [...pending];
      pending.clear();
      try {
        const files = git("-C", root, "ls-files", "-coz", "--exclude-standard", "--", ...paths);
        for (const file of new Set([
          ...files,
          ...paths.filter((p) => !fs.existsSync(path.join(root, p))),
        ]))
          sync(file);
      } catch (error) {
        console.error("Talos Dev sync failed", error.message);
      }
    }, 80);
  });
}
// Catch edits made during dependency installation and overlay preparation.
for (const file of git("--work-tree=" + root, "diff", "--name-only", "-z", "HEAD", "--", ...dirs))
  sync(file);
for (const file of git(
  "--work-tree=" + root,
  "ls-files",
  "-oz",
  "--exclude-standard",
  "--",
  ...dirs,
))
  sync(file);
console.log("Talos Dev is watching " + root);
