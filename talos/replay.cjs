const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const assert = require("node:assert/strict");

const { apply, roots } = require("./overlay.cjs");
const staged = execFileSync("git", ["write-tree"], { encoding: "utf8" }).trim();
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "talos-replay-"));
const env = {
  ...process.env,
  GIT_INDEX_FILE: path.join(temp, "index"),
  GIT_AUTHOR_NAME: "Replay",
  GIT_COMMITTER_NAME: "Replay",
  GIT_AUTHOR_EMAIL: "replay@example.invalid",
  GIT_COMMITTER_EMAIL: "replay@example.invalid",
};
function git(...args) {
  return execFileSync("git", args, {
    env,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  }).trimEnd();
}
function commit(tree) {
  return git("commit-tree", tree, "-m", "Disposable replay");
}
function merge(base, left, right, label) {
  try {
    return git(
      "merge-tree",
      "--write-tree",
      "--name-only",
      "--merge-base=" + base,
      left,
      right,
    ).split("\n")[0];
  } catch (error) {
    if (error.status !== 1) throw error;
    const conflicts = error.stdout.split("\n\n")[0].split("\n").slice(1);
    throw new Error(label + ": " + conflicts.length + " conflicts\n" + conflicts.join("\n"), {
      cause: error,
    });
  }
}
function archive(tree) {
  git("read-tree", tree);
  const moves = [];
  for (const entry of git("ls-files", "-s", "README.md", ".github/workflows").split("\n")) {
    if (!entry) continue;
    const [info, file] = entry.split("\t");
    if (file === ".github/workflows/talos-sync.yml") continue;
    if (file === ".github/workflows/talos-release.yml") continue;
    if (file === ".github/workflows/talos-ota.yml") continue;
    if (file === ".github/workflows/talos-windows.yml") continue;
    const dest =
      file === "README.md"
        ? "talos/upstream-README.md"
        : "talos/upstream-workflows/" + path.basename(file);
    const [mode, oid] = info.split(" ");
    moves.push("0 " + "0".repeat(oid.length) + "\t" + file, mode + " " + oid + "\t" + dest);
  }
  if (moves.length)
    execFileSync("git", ["update-index", "--index-info"], { env, input: moves.join("\n") + "\n" });
  return commit(git("write-tree"));
}

try {
  const lines = fs.readFileSync("talos/releases", "utf8").trim().split("\n");
  assert.equal(lines.length, 6);
  assert.equal(lines.at(-1), fs.readFileSync("talos/upstream", "utf8").trim());
  const releases = lines.map((line) => {
    assert.match(line, /^v\d+\.\d+\.\d+ [0-9a-f]{40}$/);
    const [tag, sha] = line.split(" ");
    if (git("tag", "-l", tag))
      assert.equal(git("rev-parse", tag + "^{commit}"), sha, "Moved tag " + tag);
    git("read-tree", sha);
    execFileSync("bash", ["talos/sync/keep-community-files.sh", staged], { env });
    return { tag, sha, tree: git("write-tree") };
  });
  const current = commit(staged);
  const latest = releases.at(-1).tree;
  // These fixes landed on v0.1.18 and touch lines that earlier upgrades replaced.
  // Move just those edits back to their original point in the replay.
  const fixesAt = releases.findIndex(({ tag }) => tag === "v0.1.18");
  let seed = current;
  let fixes;
  if (fixesAt > 0) {
    const base = releases[fixesAt].tree;
    git("read-tree", base);
    git(
      "restore",
      "--staged",
      "--source=f5df3d8a71e5c04a8995ea57eb68b0c4b3e5c622",
      "--",
      "packages/client-runtime/src/connection/routes.ts",
      "packages/shared/src/markdownLinks.ts",
      "vite.config.ts",
    );
    fixes = commit(git("write-tree"));
    seed = commit(merge(fixes, current, base, "unapply v0.1.18 fixes"));
  }
  // Transplant the current fork onto the oldest release, keeping each release's own workflows.
  let fork = commit(merge(archive(latest), archive(releases[0].tree), seed, "seed"));
  for (const [i, { tag, sha }] of releases.entries()) {
    if (i) {
      const previous = releases[i - 1];
      git("merge-base", "--is-ancestor", previous.sha, sha);
      assert.notEqual(previous.sha, sha);
      fork = archive(merge(previous.tree, fork, releases[i].tree, tag));
      if (i === fixesAt) fork = commit(merge(releases[i].tree, fork, fixes, "v0.1.18 fixes"));
      assert.equal(git("diff", "--name-only", current, fork, "--", ".github/workflows"), "");
      console.log(previous.tag + " -> " + tag + ": 0 conflicts");
    }
    git("read-tree", fork);
    const dir = path.join(temp, tag);
    const files = git("ls-files", "-z", "--", ...roots);
    execFileSync("git", ["checkout-index", "--prefix=" + dir + "/", "-z", "--stdin"], {
      env,
      input: files,
    });
    apply(dir, files.split("\0"));
    console.log(tag + ": identity checks passed");
    fs.rmSync(dir, { recursive: true });
  }
  assert.equal(git("diff", "--name-only", current, fork), "", "Replay diverged from current fork");
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
