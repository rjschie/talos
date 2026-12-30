#!/usr/bin/env node
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const assert = require("node:assert/strict");

const repo = "rjschie/talos";
function run(command, args, options = {}) {
  return execFileSync(command, args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    ...options,
  }).trimEnd();
}
const git = (...args) => run("git", args);
const api = (endpoint) => JSON.parse(run("gh", ["api", "repos/" + repo + "/" + endpoint]));

function bump(tag, kind) {
  const parts = tag.slice(1).split(".").map(Number);
  const index = ["major", "minor", "patch"].indexOf(kind);
  assert(index >= 0, "Choose patch, minor or major");
  parts[index]++;
  return "v" + parts.map((n, i) => (i > index ? 0 : n)).join(".");
}

function coverage(commits, decisions, notes) {
  const counts = { included: 0, consolidated: 0, excluded: 0, unaccounted: 0 };
  assert.deepEqual(
    Object.keys(decisions).sort(),
    commits.map((c) => c.sha).sort(),
    "Coverage must match the entire range",
  );
  for (const { sha } of commits) {
    const decision = decisions[sha];
    const match =
      typeof decision === "string" && /^(included|consolidated|excluded): (.+)$/.exec(decision);
    if (!match || !match[2].trim()) {
      counts.unaccounted++;
      continue;
    }
    const [, kind, detail] = match;
    if (kind !== "excluded")
      assert(notes.includes(detail.trim()), sha + " names a missing release note");
    counts[kind]++;
  }
  return counts;
}

function main([kind = "patch", action = "prepare", token, ...extra]) {
  assert(
    ["prepare", "review", "publish"].includes(action) &&
      !extra.length &&
      (action === "publish" ? /^[a-f0-9]{64}$/.test(token ?? "") : !token),
    "Usage: node talos/tag.cjs patch|minor|major [review|publish APPROVED_DIGEST]",
  );
  process.chdir(path.resolve(__dirname, ".."));
  assert.equal(git("branch", "--show-current"), "main", "Use main");
  const remote = git("remote", "get-url", "--push", "--all", "origin");
  assert(
    /^(?:git@(?:github-personal|github\.com):|https:\/\/github\.com\/)rjschie\/talos(?:\.git)?$/.test(
      remote,
    ),
    "Expected only the Talos fork",
  );
  const head = git("rev-parse", "HEAD");
  assert.equal(
    git("ls-remote", remote, "refs/heads/main").split("\t")[0],
    head,
    "Sync main with GitHub first",
  );
  const [previous, base] = run("bash", ["talos/latest-tag.sh"]).split(" ");
  assert(
    base && git("rev-parse", previous + "^{commit}") === base,
    "Fetch missing tags or investigate a moved tag",
  );
  git("merge-base", "--is-ancestor", base, head);
  assert.notEqual(base, head, "No changes since the last release");
  const tag = bump(previous, kind);
  const file = "talos/release-notes/" + tag + ".md";
  const dirty = git("status", "--porcelain", "--untracked-files=all");
  assert(
    !dirty || (action === "review" && [" M " + file, "?? " + file].includes(dirty)),
    "Expected clean main. Only the unstaged release notes may change during review",
  );
  const dir = path.join(git("rev-parse", "--absolute-git-dir"), "talos-reviews", tag);
  const state = path.join(dir, "coverage.json");
  const plan =
    action === "prepare"
      ? { previous, base, head, tag }
      : JSON.parse(fs.readFileSync(state, "utf8"));
  assert.deepEqual(
    [plan.previous, plan.base, plan.tag],
    [previous, base, tag],
    "Release base changed",
  );
  const notesCommit = head !== plan.head;
  if (notesCommit) {
    assert(
      action === "publish" &&
        git("show", "-s", "--format=%P", head) === plan.head &&
        git("diff", "--name-only", plan.head, head) === file,
      "Main changed. Prepare again",
    );
  }
  const range = base + ".." + plan.head;
  const commits = git("rev-list", range)
    .split("\n")
    .map((sha) => ({ sha }));
  console.log(previous + " → " + tag + " at " + head);
  if (action === "prepare") {
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(state)) {
      const old = JSON.parse(fs.readFileSync(state, "utf8"));
      if (old.head !== head || old.base !== base) fs.renameSync(state, state + "." + Date.now());
    }
    if (!fs.existsSync(state))
      fs.writeFileSync(
        state,
        JSON.stringify(
          { ...plan, decisions: Object.fromEntries(commits.map((c) => [c.sha, ""])) },
          null,
          2,
        ) + "\n",
      );
    for (const mode of ["--no-merges", "--merges"])
      console.log(git("log", mode, "--format=%H %P%n%B", range));
    console.log(git("diff", "--stat", base, head));
    console.log(commits.length + " commits. Review " + state + " and " + file);
    return;
  }
  const notes = fs.readFileSync(file, "utf8");
  assert(notes.trim() && !/^\s*(?:TODO|TBD)\b/im.test(notes), "Finish release notes first");
  const counts = coverage(commits, plan.decisions, notes);
  if (notesCommit) counts.excluded++;
  console.log(counts);
  assert(!counts.unaccounted, "Account for every commit");
  const rendered = run("bash", ["talos/release-notes.sh"], {
    env: { ...process.env, VERSION: tag.slice(1), COMMIT: plan.head },
  });
  const digest = createHash("sha256")
    .update(JSON.stringify([plan, notes, rendered]))
    .digest("hex");
  if (action === "review") {
    console.log(rendered + "\n\nApproval digest " + digest);
    return;
  }
  assert.equal(token, digest, "Review changed. Request approval again");
  if (notesCommit) console.log(head + " excluded: approved release notes only");
  const runs = api(
    "actions/workflows/talos-sync.yml/runs?event=push&branch=main&head_sha=" + head + "&per_page=1",
  );
  const ci = runs.workflow_runs[0];
  assert(
    ci?.head_sha === head && ci.conclusion === "success",
    "Wait for successful main push CI at " + head,
  );
  assert.equal(api("releases/latest").tag_name, previous, "Latest stable tag has not shipped");
  assert.equal(git("ls-remote", remote, "refs/heads/main").split("\t")[0], head, "Main moved");
  const ref = "refs/tags/" + tag;
  assert(!git("ls-remote", remote, ref) && !git("tag", "-l", tag), "Tag already exists");
  const object = run("git", ["mktag"], {
    input:
      "object " +
      head +
      "\ntype commit\ntag " +
      tag +
      "\ntagger " +
      git("var", "GIT_COMMITTER_IDENT") +
      "\n\nTalos " +
      tag +
      "\n",
  });
  git("-c", "push.followTags=false", "push", remote, object + ":" + ref);
  assert.equal(
    git("ls-remote", remote, ref + "^{}").split("\t")[0],
    head,
    "Check the published tag",
  );
  console.log("https://github.com/" + repo + "/actions/workflows/talos-release.yml");
}

module.exports = { bump, coverage };
if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
