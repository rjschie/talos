const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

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

const version = JSON.parse(fs.readFileSync("apps/web/package.json", "utf8")).version;
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const watched = (file) => dirs.some((dir) => file.startsWith(dir + "/"));
const overlayInput = (file) =>
  file.startsWith("talos/") &&
  (file.endsWith(".cjs") || file === "talos/upstream" || file === "talos/links/wrangler.json");

function regular(file) {
  return (
    fs.lstatSync(file, { throwIfNoEntry: false })?.isFile() &&
    fs.realpathSync.native(file) === path.resolve(file)
  );
}

function write(file, contents) {
  const existing = fs.lstatSync(file, { throwIfNoEntry: false });
  if (existing && (!existing.isFile() || fs.realpathSync.native(file) !== path.resolve(file)))
    return;
  if (contents === undefined) {
    if (existing) fs.unlinkSync(file);
    return;
  }
  if (existing && fs.readFileSync(file).equals(contents)) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.realpathSync(path.dirname(file)) === path.resolve(path.dirname(file)))
    fs.writeFileSync(file, contents);
}

function sync(paths) {
  const files = new Set(paths.filter(watched));
  let reload = false;
  for (const file of paths) {
    if (overlayInput(file)) {
      const src = path.join(root, file);
      write(file, regular(src) ? fs.readFileSync(src) : undefined);
      reload = true;
    } else if (file.startsWith("talos/files/")) {
      const target = file.slice("talos/files/".length).replace(/\.template$/, "");
      if (watched(target)) files.add(target);
    }
  }
  if (reload) {
    for (const id of Object.keys(require.cache)) {
      if (id.startsWith(__dirname + path.sep)) delete require.cache[id];
    }
  }
  if (!reload && !files.size) return;
  const { isSource, transformSource, sharedMark } = require("./overlay.cjs");
  if (reload) {
    for (const file of git("-C", root, "ls-files", "-coz", "--exclude-standard", "--", ...dirs)) {
      if (isSource(file) && !file.includes("/i18n/translations/")) files.add(file);
    }
  }
  // Finish all transforms before publishing any changes to the running app.
  const wordmarkSource = read(sharedMark);
  const updates = new Map();
  for (const file of files) {
    const src = path.join(root, file);
    const asset = path.join(root, "talos/files", file);
    const override = [asset, asset + ".template"].find(regular);
    if (override && regular(src)) updates.set(file, fs.readFileSync(override));
    else if (!fs.existsSync(src)) updates.set(file, undefined);
    else if (regular(src)) {
      const contents = isSource(file)
        ? Buffer.from(transformSource(file, read(file), version, wordmarkSource))
        : fs.readFileSync(src);
      updates.set(file, contents);
    }
  }
  for (const [file, contents] of updates) write(file, contents);
}

const pending = new Set();
let timer;
for (const dir of [...dirs, "talos"]) {
  fs.watch(path.join(root, dir), { recursive: true }, (_, name) => {
    if (!name) return;
    pending.add(path.join(dir, name));
    clearTimeout(timer);
    timer = setTimeout(() => {
      const paths = [...pending];
      pending.clear();
      try {
        const files = git("-C", root, "ls-files", "-coz", "--exclude-standard", "--", ...paths);
        sync([...files, ...paths.filter((p) => !fs.existsSync(path.join(root, p)))]);
      } catch (error) {
        console.error("Talos Dev sync failed", error.message);
      }
    }, 80);
  });
}
// Catch edits made during dependency installation and overlay preparation.
const snapshot = ["-C", root, "--git-dir=" + path.resolve(".git"), "--work-tree=" + root];
try {
  sync([
    ...git(...snapshot, "diff", "--name-only", "-z", "HEAD", "--", ...dirs, "talos"),
    ...git(...snapshot, "ls-files", "-oz", "--exclude-standard", "--", ...dirs, "talos"),
  ]);
} catch (error) {
  console.error("Talos Dev sync failed", error.message);
}
console.log("Talos Dev is watching " + root);
