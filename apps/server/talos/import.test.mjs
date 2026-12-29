import * as NodeAssert from "node:assert/strict";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeSqlite from "node:sqlite";
import { it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Sqlite from "@t3tools/shared/nodeSqliteClient";
import { runMigrations } from "../src/persistence/Migrations.ts";
import { mergeHistory } from "../../../talos/desktop-import.cjs";
import { importHistory } from "../../../talos/import.cjs";

it.effect("merge a WAL snapshot repeatedly without replacing local history or access", () =>
  Effect.gen(function* () {
    const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "talos-history-"));
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => NodeFS.rmSync(root, { recursive: true, force: true })),
    );
    const source = NodePath.join(root, "source");
    const home = NodePath.join(root, "target");
    const files = NodePath.join(source, "attachments");
    NodeFS.mkdirSync(files, { recursive: true });
    const filename = NodePath.join(source, "statev2.sqlite");
    yield* runMigrations({ toMigrationInclusive: 185 }).pipe(
      Effect.provide(Sqlite.layer({ filename })),
    );
    const db = new NodeSqlite.DatabaseSync(filename);
    yield* Effect.addFinalizer(() => Effect.sync(() => db.close()));
    db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA wal_autocheckpoint=0;
    INSERT INTO projection_projects(project_id,title,workspace_root,scripts_json,created_at,updated_at,auto_pull)
      VALUES('p','Project','/project','[]','now','now',1);
    INSERT INTO orchestration_v2_projection_threads(thread_id,project_id,title,default_provider,runtime_mode,interaction_mode,created_at,updated_at,payload_json)
      VALUES('t','p','Thread','codex','default','default','now','now','{"projectId":"p","guestShare":{"id":"shared"},"pullRequests":[{"watch":{}}]}');
    INSERT INTO orchestration_events(event_id,aggregate_kind,stream_id,stream_version,event_type,occurred_at,actor_kind,payload_json,metadata_json)
      VALUES('event','thread','t',1,'thread.created','now','user','{"title":"Thread","projectId":"p","guestShare":{"id":"shared"}}','{}');
    INSERT INTO orchestration_v2_projection_messages(message_id,thread_id,role,streaming,created_at,updated_at,payload_json)
      VALUES('m','t','user',0,'now','now','{"text":"hello","attachments":[{"id":"file1","sizeBytes":4,"type":"file","name":"report.pdf"}]}');
    INSERT INTO auth_pairing_links(id,credential,method,scopes,subject,created_at,expires_at)
      VALUES('link','credential','test','[]','user','now','later');
    INSERT INTO auth_sessions(session_id,subject,scopes,method,issued_at,expires_at) VALUES('s','user','[]','test','now','later');
    INSERT INTO peer_environment_links(environment_id,secret_name,label,urls_json,access,linked_at,expires_at)
      VALUES('peer','key','test','[]','test','now','later');
    INSERT INTO scheduled_tasks(task_id,title,prompt,enabled,schedule_json,project_id,workspace_strategy_json,model_selection_json,runtime_mode,interaction_mode,created_by,creation_source,created_at,updated_at,next_run_at,last_run_status,run_count,webhook_token,webhook_secret)
      VALUES('task','Title','prompt',1,'{}','p','{}','{}','default','default','user','user','now','now','later','never',0,'token','secret');
    INSERT INTO workflow_runs(run_id,workflow,version,engine_tag,idempotency_key,title,status,started_at,updated_at,input_json)
      VALUES('run','test','1','test','key','Workflow','waiting','now','now','{}');
    INSERT INTO workflow_hooks VALUES('hook','token');
  `);
    NodeFS.writeFileSync(NodePath.join(source, "environment-id"), "old");
    NodeFS.writeFileSync(NodePath.join(files, "unused.png"), "unused");
    NodeFS.writeFileSync(NodePath.join(files, "file1.pdf.txt"), "text");
    const file = NodePath.join(files, "file1.pdf");
    db.exec("UPDATE scheduled_tasks SET last_run_status='running'");
    NodeAssert.throws(() => importHistory(source, home), /active runs/);
    db.exec("UPDATE scheduled_tasks SET last_run_status='never'");
    const wal = NodeFS.readFileSync(filename + "-wal");
    NodeAssert.ok(wal.length > 0);
    NodeAssert.throws(() => importHistory(source, home), /Missing attachment/);
    NodeAssert.deepEqual(NodeFS.readdirSync(root), ["source"]);
    NodeFS.symlinkSync(filename, file);
    NodeAssert.throws(() => importHistory(source, home), /regular file/);
    NodeFS.unlinkSync(file);
    NodeFS.writeFileSync(file, "bad");
    NodeAssert.throws(() => importHistory(source, home), /Incomplete attachment/);
    const desktop = NodePath.join(root, "desktop");
    const profile = NodePath.join(desktop, "userdata");
    const read = (...parts) => NodeFS.readFileSync(NodePath.join(...parts), "utf8");
    NodeFS.mkdirSync(NodePath.join(profile, "secrets"), { recursive: true });
    NodeFS.writeFileSync(NodePath.join(profile, "environment-id"), "old host");
    NodeFS.writeFileSync(NodePath.join(profile, "secrets", "talos-push.bin"), "host key");
    const local = NodePath.join(profile, "statev2.sqlite");
    yield* runMigrations().pipe(Effect.provide(Sqlite.layer({ filename: local })));
    const seed = new NodeSqlite.DatabaseSync(local);
    seed.exec(`
      INSERT INTO projection_projects(project_id,title,workspace_root,scripts_json,created_at,updated_at,auto_pull)
        VALUES('mine','Local','/project','[]','now','now',1);
      INSERT INTO orchestration_v2_projection_threads(thread_id,project_id,title,default_provider,runtime_mode,interaction_mode,created_at,updated_at,payload_json)
        VALUES('local','mine','Keep me','codex','default','default','now','now','{}');
      INSERT INTO auth_sessions(session_id,subject,scopes,method,issued_at,expires_at) VALUES('local','user','[]','test','now','later');
      INSERT INTO orchestration_events(event_id,aggregate_kind,stream_id,stream_version,event_type,occurred_at,actor_kind,payload_json,metadata_json)
        VALUES('local-event','thread','local',1,'thread.created','now','user','{}','{}');
    `);
    seed.close();
    NodeAssert.throws(() => mergeHistory(source, profile), /Incomplete attachment/);
    NodeAssert.deepEqual(NodeFS.readdirSync(desktop), ["userdata"]);
    NodeAssert.equal(read(profile, "environment-id"), "old host");
    NodeFS.writeFileSync(file, "data");
    const lock = new NodeSqlite.DatabaseSync(NodePath.join(source, "server-owner.sqlite"));
    try {
      lock.exec("BEGIN EXCLUSIVE");
      NodeAssert.throws(() => mergeHistory(source, profile), /background server/);
    } finally {
      lock.close();
    }
    const attachment = NodePath.join(profile, "attachments", "file1.pdf");
    NodeFS.mkdirSync(NodePath.dirname(attachment));
    NodeFS.writeFileSync(attachment, "mine");
    NodeAssert.throws(() => mergeHistory(source, profile), /Conflicting attachment/);
    NodeAssert.equal(read(attachment), "mine");
    NodeFS.unlinkSync(attachment);
    const { backup, count, added } = mergeHistory(source, profile);
    NodeAssert.equal(added, 1);
    NodeAssert.equal(count, 1);
    NodeAssert.equal(read(backup, "userdata", "environment-id"), "old host");
    NodeAssert.equal(read(profile, "environment-id"), "old host");
    NodeAssert.equal(read(profile, "secrets", "talos-push.bin"), "host key");
    NodeAssert.equal(read(profile, "attachments", "file1.pdf"), "data");
    const previous = new NodeSqlite.DatabaseSync(
      NodePath.join(backup, "userdata", "statev2.sqlite"),
      { readOnly: true },
    );
    NodeAssert.equal(
      previous.prepare("SELECT count(*) n FROM orchestration_v2_projection_threads").get().n,
      1,
    );
    previous.close();
    const edit = new NodeSqlite.DatabaseSync(local);
    edit.exec(
      "UPDATE orchestration_v2_projection_threads SET title='My edits' WHERE thread_id='t'",
    );
    edit.close();
    const repeat = mergeHistory(source, profile);
    NodeAssert.equal(repeat.added, 0);
    NodeAssert.equal(repeat.skipped, 1);
    const merged = new NodeSqlite.DatabaseSync(local, { readOnly: true });
    NodeAssert.deepEqual(
      merged
        .prepare(
          "SELECT title FROM orchestration_v2_projection_threads WHERE project_id='mine' ORDER BY thread_id",
        )
        .all()
        .map((r) => r.title),
      ["Keep me", "My edits"],
    );
    NodeAssert.equal(
      merged
        .prepare(
          "SELECT json_extract(payload_json,'$.projectId') id FROM orchestration_v2_projection_threads WHERE thread_id='t'",
        )
        .get().id,
      "mine",
    );
    NodeAssert.equal(
      merged
        .prepare(
          "SELECT json_extract(payload_json,'$.projectId') id FROM orchestration_events WHERE sequence=2",
        )
        .get().id,
      "mine",
    );
    NodeAssert.equal(merged.prepare("SELECT count(*) n FROM projection_projects").get().n, 1);
    NodeAssert.equal(
      merged.prepare("SELECT title FROM projection_projects WHERE auto_pull=1").get().title,
      "Local",
    );
    NodeAssert.deepEqual(
      merged
        .prepare("SELECT session_id FROM auth_sessions")
        .all()
        .map((r) => r.session_id),
      ["local"],
    );
    NodeAssert.equal(
      merged.prepare("SELECT project_id FROM scheduled_tasks WHERE enabled=0").get().project_id,
      "mine",
    );
    merged.close();
    NodeFS.mkdirSync(home);
    NodeAssert.equal(importHistory(source, home), 1);
    NodeAssert.throws(() => importHistory(source, home), /empty Talos home/);
    NodeAssert.deepEqual(NodeFS.readFileSync(filename + "-wal"), wal);
    NodeAssert.equal(db.prepare("SELECT enabled FROM scheduled_tasks").get().enabled, 1);
    db.exec(`
      INSERT INTO projection_projects(project_id,title,workspace_root,scripts_json,created_at,updated_at)
        VALUES('next','New project','/new','[]','now','now');
      INSERT INTO orchestration_v2_projection_threads(thread_id,project_id,title,default_provider,runtime_mode,interaction_mode,created_at,updated_at,payload_json)
        VALUES('new','next','New thread','codex','default','default','now','now','{}');
    `);
    NodeFS.unlinkSync(file);
    const incremental = mergeHistory(source, profile);
    NodeAssert.equal(incremental.added, 1);
    NodeAssert.equal(incremental.skipped, 1);
    const updated = new NodeSqlite.DatabaseSync(local, { readOnly: true });
    NodeAssert.equal(
      updated
        .prepare(
          "SELECT p.title FROM projection_projects p JOIN orchestration_v2_projection_threads USING(project_id) WHERE thread_id='new'",
        )
        .get().title,
      "New project",
    );
    updated.close();
    const data = NodePath.join(home, "userdata");
    NodeAssert.deepEqual(NodeFS.readdirSync(data).sort(), [
      "attachments",
      "settings.json",
      "statev2.sqlite",
    ]);
    NodeAssert.deepEqual(NodeFS.readdirSync(NodePath.join(data, "attachments")).sort(), [
      "file1.pdf",
      "file1.pdf.txt",
    ]);
    NodeAssert.equal(
      NodeFS.readFileSync(NodePath.join(data, "attachments", "file1.pdf"), "utf8"),
      "data",
    );
    // A newer Talos must still be able to upgrade an imported T3 snapshot.
    const imported = NodePath.join(data, "statev2.sqlite");
    yield* runMigrations().pipe(Effect.provide(Sqlite.layer({ filename: imported })));
    const copy = new NodeSqlite.DatabaseSync(imported, {
      readOnly: true,
    });
    yield* Effect.addFinalizer(() => Effect.sync(() => copy.close()));
    const one = (sql) => copy.prepare(sql).get();
    NodeAssert.equal(
      one("SELECT title FROM projection_projects WHERE auto_pull=0").title,
      "Project",
    );
    NodeAssert.deepEqual(
      JSON.parse(one("SELECT payload_json FROM orchestration_v2_projection_threads").payload_json),
      { projectId: "p", pullRequests: [{}] },
    );
    NodeAssert.deepEqual(
      JSON.parse(one("SELECT payload_json FROM orchestration_events").payload_json),
      {
        title: "Thread",
        projectId: "p",
      },
    );
    NodeAssert.equal(
      JSON.parse(one("SELECT payload_json FROM orchestration_v2_projection_messages").payload_json)
        .text,
      "hello",
    );
    for (const table of [
      "auth_pairing_links",
      "auth_sessions",
      "peer_environment_links",
      "workflow_hooks",
    ])
      NodeAssert.equal(one("SELECT * FROM " + table), undefined);
    NodeAssert.equal(
      one(
        "SELECT prompt FROM scheduled_tasks WHERE enabled=0 AND next_run_at IS NULL AND webhook_token IS NULL AND webhook_secret IS NULL",
      ).prompt,
      "prompt",
    );
    NodeAssert.equal(one("SELECT status FROM workflow_runs WHERE held=1").status, "paused");
  }),
);
