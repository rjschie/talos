const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const {
  attachmentRelativePath,
  threadHtmlRenderAttachmentIds,
} = require("../apps/server/src/attachmentStore.ts");

const { importPreferences, manualScripts, files: preferenceFiles } = require("./preferences.cjs");
const database = "statev2.sqlite";
const stat = (file) => fs.lstatSync(file, { throwIfNoEntry: false, bigint: true });

function fingerprint(file) {
  const info = stat(file);
  if (!info) return null;
  if (!info.isFile()) throw new Error("Expected a regular file: " + file);
  return [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join(":");
}

function requireEmpty(home) {
  const info = stat(home);
  if (info && (!info.isDirectory() || fs.readdirSync(home).length)) {
    throw new Error("Use a new or empty Talos home: " + home);
  }
}

function copyAttachments(db, source, destination, merging) {
  const filter = (id) => (merging ? id + " IN fresh" : "1");
  const dir = path.join(source, "attachments");
  const info = stat(dir);
  if (info && !info.isDirectory()) throw new Error("Invalid attachments directory");
  const files = new Map();
  const names = info ? fs.readdirSync(dir) : [];
  for (const name of names) {
    const match = /^([a-z0-9_-]+)\.[a-z0-9]{1,10}$/i.exec(name);
    if (!match || name.endsWith(".part")) continue;
    if (files.has(match[1])) throw new Error("Ambiguous attachment: " + match[1]);
    files.set(match[1], name);
  }

  const target = path.join(destination, "attachments");
  if (!stat(target)) fs.mkdirSync(target);
  if (!stat(target).isDirectory()) throw new Error("Invalid Talos attachments directory");
  const existing = new Map(
    fs
      .readdirSync(target)
      .filter((name) => /^[a-z0-9_-]+\.[a-z0-9]{1,10}$/i.test(name))
      .map((name) => [name.split(".")[0], name]),
  );
  const copied = new Set();
  function copy(name) {
    const file = path.join(dir, name);
    const before = fingerprint(file);
    const dest = path.join(target, name);
    if (fingerprint(dest)) {
      if (!fs.readFileSync(file).equals(fs.readFileSync(dest)))
        throw new Error("Conflicting attachment: " + name);
    } else fs.copyFileSync(file, dest, fs.constants.COPYFILE_EXCL);
    if (before !== fingerprint(file)) throw new Error("Attachment changed: " + name);
  }
  function include(id, size) {
    const name = files.get(id);
    if (!name) throw new Error("Missing attachment: " + id);
    if (!copied.has(id)) {
      if (existing.has(id) && existing.get(id) !== name)
        throw new Error("Conflicting attachment: " + id);
      copy(name);
      copied.add(id);
    }
    if (size != null && fs.statSync(path.join(target, name)).size !== size) {
      throw new Error("Incomplete attachment: " + name);
    }
  }
  for (const row of db
    .prepare(`
    SELECT a.value AS attachment FROM orchestration_v2_projection_messages m,
      json_each(m.payload_json, '$.attachments') a WHERE ${filter("m.thread_id")}
    UNION ALL SELECT a.value FROM orchestration_v2_projection_turn_items item,
      json_each(item.payload_json,'$.questionAnswer.attachmentsByQuestionId') q,
      json_each(q.value) a WHERE item.type='user_input_request' AND ${filter("item.thread_id")}
    UNION ALL SELECT a.value FROM projection_thread_messages m, json_each(m.attachments_json) a WHERE ${filter("m.thread_id")}
  `)
    .iterate()) {
    const item = JSON.parse(row.attachment);
    const expected = attachmentRelativePath(item);
    if (expected && expected !== files.get(item.id))
      throw new Error("Missing attachment: " + expected);
    include(item.id, item.fullSizeBytes ?? item.sizeBytes);
  }
  for (const row of db
    .prepare(`
    SELECT thread_id,payload_json FROM orchestration_v2_projection_turn_items
    WHERE ${filter("thread_id")} AND type='dynamic_tool'  AND (instr(payload_json,'attachmentId') OR instr(payload_json,'preview_recording_stop'))
  `)
    .iterate()) {
    for (const id of threadHtmlRenderAttachmentIds(row.thread_id, [JSON.parse(row.payload_json)]))
      include(id);
  }
  // An edit or rollback can leave only the event referencing a file. T3 may have reclaimed it.
  for (const table of ["orchestration_events", "orchestration_v2_events"]) {
    for (const { payload_json } of db
      .prepare(`SELECT payload_json FROM ${table}
      WHERE ${filter(table === "orchestration_events" ? "stream_id" : "thread_id")} AND (instr(payload_json, 'attachment') OR instr(payload_json, 'Attachment'))`)
      .iterate()) {
      for (const match of payload_json.matchAll(
        /"(?:id|attachmentId)"\s*:\s*"([a-zA-Z0-9_-]+)"/g,
      )) {
        if (files.has(match[1])) include(match[1]);
      }
    }
  }
  for (const name of names) {
    const match = /^([a-z0-9_-]+)\.[a-z0-9]{1,10}(?:-v\d+)?\.txt$/i.exec(name);
    if (match && copied.has(match[1])) copy(name);
  }
  return copied.size;
}

function sanitize(db) {
  const head = db
    .prepare(
      "SELECT migration_id, name FROM effect_sql_migrations ORDER BY migration_id DESC LIMIT 1",
    )
    .get();
  if (head?.migration_id !== 185 || head.name !== "FewerEventIndexWrites") {
    throw new Error("Unsupported T3 schema. Expected migration 185. Check both versions.");
  }
  if (
    db
      .prepare(`SELECT 1 FROM orchestration_v2_projection_runs
    WHERE status NOT IN ('completed','failed','cancelled','interrupted','rolled_back')
    UNION ALL SELECT 1 FROM scheduled_tasks WHERE last_run_status = 'running' LIMIT 1`)
      .get()
  ) {
    throw new Error("Finish or cancel active runs in T3 before importing.");
  }
  db.function("manual_scripts", (raw) => JSON.stringify(manualScripts(JSON.parse(raw), database)));
  db.exec(`
    PRAGMA secure_delete = ON;
    BEGIN;
    DELETE FROM auth_sessions;
    DELETE FROM auth_connect_devices;
    DELETE FROM auth_pairing_links;
    DELETE FROM peer_environment_links;
    DELETE FROM layout_command_approvals;
    DELETE FROM issue_tracker_bindings;
    DELETE FROM issue_tracker_accounts;
    DELETE FROM scheduled_task_webhook_pending;
    DELETE FROM scheduled_task_webhook_deliveries;
    DELETE FROM scheduled_task_webhook_relay_deliveries;
    DELETE FROM scheduled_task_webhook_replay_keys;
    UPDATE scheduled_tasks SET enabled=0, next_run_at=NULL, webhook_token=NULL,
      webhook_secret=NULL, last_run_webhook_delivery_id=NULL, last_run_queued=0,
      pending_outcome_thread_id=NULL, pending_outcome_message_id=NULL;
    DELETE FROM workflow_hooks;
    DELETE FROM workflow_triggers;
    UPDATE workflow_runs SET status='paused', held=1 WHERE ended_at IS NULL;
    DELETE FROM pending_settle_scripts;
    DELETE FROM orchestration_v2_effect_outbox;
    DELETE FROM orchestration_v2_thread_launch_workflows WHERE status NOT IN ('completed','failed','cancelled');
    UPDATE projection_projects SET auto_pull=0, scripts_json=manual_scripts(scripts_json);
    UPDATE orchestration_events SET payload_json=json_set(payload_json,'$.scripts',
      json(manual_scripts(json_extract(payload_json,'$.scripts'))))
      WHERE event_type LIKE 'project.%' AND json_type(payload_json,'$.scripts')='array';
    UPDATE orchestration_events SET payload_json=json_set(payload_json,'$.autoPull',json('false'))
      WHERE event_type LIKE 'project.%' AND json_extract(payload_json,'$.autoPull')=1;
  `);
  // Replaying thread events must not restore guest links or PR watches.
  for (const [table, filter] of [
    ["orchestration_v2_projection_threads", "1"],
    ["orchestration_v2_events", "event_type LIKE 'thread.%'"],
    ["orchestration_events", "event_type LIKE 'thread.%'"],
  ]) {
    const update = db.prepare(`UPDATE ${table} SET payload_json=? WHERE rowid=?`);
    for (const row of db
      .prepare(`SELECT rowid AS id,payload_json FROM ${table} WHERE ${filter}
      AND (instr(payload_json,'"guestShare"') OR instr(payload_json,'"watch"'))`)
      .iterate()) {
      const payload = JSON.parse(row.payload_json);
      delete payload.guestShare;
      delete payload.watch;
      for (const link of payload.pullRequests ?? []) delete link.watch;
      update.run(JSON.stringify(payload), row.id);
    }
  }
  db.exec("COMMIT; PRAGMA journal_mode=DELETE; VACUUM;");
  if (db.prepare("PRAGMA integrity_check").get().integrity_check !== "ok")
    throw new Error("Database integrity check failed");
}

function withSnapshot(source, data, consume) {
  // Open only the private copy. Even a read-only SQLite connection can create sidecars.
  const databaseFiles = [database, database + "-wal", database + "-journal"];
  const names = [...databaseFiles, ...preferenceFiles];
  const snapshot = () => names.map((name) => fingerprint(path.join(source, name)));
  const before = snapshot();
  if (!before[0] || before[2]) throw new Error("Expected a clean statev2.sqlite. Quit T3 first.");
  for (const [index, name] of databaseFiles.entries()) {
    if (before[index]) fs.copyFileSync(path.join(source, name), path.join(data, name));
  }
  const db = new DatabaseSync(path.join(data, database));
  let result;
  try {
    sanitize(db);
    result = consume(db);
  } finally {
    db.close();
  }
  if (snapshot().some((value, i) => value !== before[i]))
    throw new Error("Source changed. Quit T3 and retry.");
  return result;
}

function stageMerge(source, state, next) {
  const names = [
    database,
    database + "-wal",
    database + "-journal",
    database + "-shm",
    ...preferenceFiles,
  ];
  const snapshot = () => names.map((name) => fingerprint(path.join(state, name)));
  const before = snapshot();
  if (!before[0] || before[2]) throw new Error("Expected a clean Talos database.");
  fs.mkdirSync(next);
  const data = path.join(next, "userdata");
  fs.cpSync(state, data, {
    recursive: true,
    verbatimSymlinks: true,
    mode: fs.constants.COPYFILE_FICLONE,
  });
  const result = withSnapshot(source, next, (db) => {
    const counts = require("./merge.cjs").merge(db, path.join(data, database));
    importPreferences(
      source,
      data,
      db
        .prepare(`
      SELECT p.id, p.mapped, src.scripts_json AS scripts, dst.scripts_json AS existing
      FROM projects p JOIN main.projection_projects src ON src.project_id=p.id
      LEFT JOIN dest.projection_projects dst ON dst.project_id=p.mapped AND p.id NOT IN new_projects
      WHERE src.deleted_at IS NULL`)
        .all(),
    );
    const count = copyAttachments(db, source, data, true);
    return { ...counts, count };
  });
  if (snapshot().some((v, i) => v !== before[i]))
    throw new Error("Talos changed. Stop the server and retry.");
  return result;
}

function importHistory(from, to) {
  const source = fs.realpathSync(from);
  const home = path.resolve(to);
  requireEmpty(home);
  const parent = fs.realpathSync(path.dirname(home));
  if ((parent + path.sep).startsWith(source + path.sep))
    throw new Error("Destination inside source");
  const stage = fs.mkdtempSync(path.join(parent, ".talos-import-"));
  try {
    const data = path.join(stage, "userdata");
    fs.mkdirSync(data);
    const attachments = withSnapshot(source, data, (db) => {
      importPreferences(
        source,
        data,
        db
          .prepare(`
        SELECT project_id AS id, project_id AS mapped, scripts_json AS scripts
        FROM projection_projects WHERE deleted_at IS NULL`)
          .all(),
      );
      return copyAttachments(db, source, data, false);
    });
    requireEmpty(home);
    fs.renameSync(stage, home);
    return attachments;
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

module.exports = { importHistory, stageMerge };
if (require.main === module) {
  try {
    if (process.argv.length !== 4)
      throw new Error("Usage: node talos/import.cjs <T3 userdata> <Talos home>");
    const state = path.resolve(process.argv[3], "userdata");
    if (stat(state)) {
      const { added, skipped, backup } = require("./desktop-import.cjs").mergeHistory(
        process.argv[2],
        state,
      );
      console.log(
        `Imported preferences and added ${added} threads. Skipped ${skipped}. Backup: ${backup}`,
      );
    } else {
      const count = importHistory(process.argv[2], process.argv[3]);
      console.log(
        `Preferences and history imported with ${count} attachments. Pair devices again. Schedules are paused.`,
      );
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
