const fs = require("node:fs");
const path = require("node:path");
const { execFileSync, spawn } = require("node:child_process");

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
  (file.startsWith("talos/connected-desktop/") ||
    file.endsWith(".cjs") ||
    file === "talos/upstream" ||
    file === "talos/links/wrangler.json");

function regular(file) {
  return (
    fs.lstatSync(file, { throwIfNoEntry: false })?.isFile() &&
    fs.realpathSync.native(file) === path.resolve(file)
  );
}

// The initial desktop pack is already on disk. Start its compiler on the first relevant edit.
let compiler;
let staticClient;
// Electron uses Vite. Only a non-loopback browser needs a static client.
if (process.argv[3] !== "ios") {
  const profile = process.env.TALOS_HOME;
  fs.watch(profile, (_, name) => {
    if (name !== "web-requested" || staticClient || !fs.existsSync(path.join(profile, name)))
      return;
    fs.unlinkSync(path.join(profile, name));
    staticClient = spawn("vp", ["run", "--filter=@t3tools/web", "build:dev"], { stdio: "inherit" });
    staticClient.once("exit", () => {
      staticClient = undefined;
    });
  });
}
function watchDesktop(file) {
  if (compiler || process.argv[3] !== "dev:desktop" || !/^(apps\/desktop|packages)\//.test(file))
    return;
  fs.rmSync("../desktop.key", { force: true });
  compiler = spawn("vp", ["pack", "--watch"], { cwd: "apps/desktop", stdio: "inherit" });
  compiler.once("exit", () => {
    compiler = undefined;
  });
}
// A body edit only needs a syntax check. Keep the bundle check for changed module links.
function moduleLinks(file, source) {
  const { module, errors } = require("vite-plus").parseSync(file, source);
  if (errors.length) throw new Error(file + ": " + errors[0].message);
  return JSON.stringify([
    module.staticImports.map(({ start, end }) => source.slice(start, end)),
    module.staticExports.flatMap(({ entries }) =>
      entries.map(({ moduleRequest, importName, exportName, localName, isType }) => [
        isType,
        importName.name,
        moduleRequest?.value,
        exportName.name,
        localName.name,
      ]),
    ),
    module.dynamicImports.map(({ start, end }) => source.slice(start, end)),
  ]);
}

let serverBuild;
let serverDirty = false;
let checkLinks = false;
const invalid = new Set();
function rebuildServer() {
  if (process.argv[3] === "ios") return;
  fs.rmSync("../server.key", { force: true });
  if (serverBuild || invalid.size) return;
  serverDirty = false;
  if (!checkLinks) {
    fs.writeFileSync("apps/server/node_modules/.talos-server-ready", String(Date.now()));
    return;
  }
  serverBuild = spawn("vp", ["pack"], {
    cwd: "apps/server",
    env: { ...process.env, TALOS_SERVER_RELOAD: "1" },
    stdio: "inherit",
  });
  serverBuild.once("exit", (code) => {
    serverBuild = undefined;
    if (serverDirty) return rebuildServer();
    if (code !== 0) return console.error("Server build failed. Keeping the running backend.");
    checkLinks = false;
    rebuildServer();
  });
}
process.on("exit", () => {
  serverBuild?.kill();
  compiler?.kill();
  staticClient?.kill();
});
process.on("SIGTERM", () => process.exit());
process.on("SIGINT", () => process.exit());

function write(file, contents) {
  const existing = fs.lstatSync(file, { throwIfNoEntry: false });
  if (existing && (!existing.isFile() || fs.realpathSync.native(file) !== path.resolve(file)))
    return;
  const before = existing ? fs.readFileSync(file) : undefined;
  invalid.delete(file);
  if (contents === undefined ? !existing : before?.equals(contents)) return;
  const server =
    process.argv[3] === "dev:desktop" &&
    /^(apps\/server|packages)\//.test(file) &&
    !/\.(test|spec)\.[cm]?[jt]sx?$/.test(file);
  if (server && contents && /\.[cm]?[jt]s$/.test(file)) {
    try {
      const links = moduleLinks(file, contents.toString());
      if (!before || moduleLinks(file, before.toString()) !== links) checkLinks = true;
    } catch (error) {
      invalid.add(file);
      console.error(error.message, "Keeping the running backend.");
      return;
    }
  } else if (server) checkLinks = true;
  if (contents === undefined) fs.unlinkSync(file);
  else {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (fs.realpathSync(path.dirname(file)) !== path.resolve(path.dirname(file))) return;
    fs.writeFileSync(file, contents);
  }
  watchDesktop(file);
  if (server) serverDirty = true;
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
  if (serverDirty) rebuildServer();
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
