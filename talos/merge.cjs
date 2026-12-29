// Both databases are private staging copies. Only history crosses into the Talos profile.
function merge(db, filename) {
  db.prepare("ATTACH DATABASE ? AS dest").run(filename);
  const one = (sql) => db.prepare(sql).get();
  if (one("SELECT max(migration_id) AS id FROM dest.effect_sql_migrations").id !== 185)
    throw new Error("Unsupported Talos schema. Expected migration 185.");
  if (
    one(`SELECT 1 FROM dest.orchestration_v2_projection_runs
    WHERE status NOT IN ('completed','failed','cancelled','interrupted','rolled_back')
    UNION ALL SELECT 1 FROM dest.scheduled_tasks WHERE last_run_status='running' LIMIT 1`)
  )
    throw new Error("Finish or cancel active runs in Talos before importing.");

  db.exec(`BEGIN;
    CREATE TEMP TABLE projects AS
      SELECT p.project_id AS id, coalesce(
        (SELECT project_id FROM dest.projection_projects WHERE project_id=p.project_id),
        (SELECT project_id FROM dest.projection_projects WHERE workspace_root=p.workspace_root
          AND deleted_at IS NULL AND p.deleted_at IS NULL ORDER BY created_at,project_id LIMIT 1),
        p.project_id) AS mapped FROM main.projection_projects p;
    CREATE UNIQUE INDEX project_map ON projects(id);
    CREATE TEMP TABLE new_projects AS SELECT id FROM projects EXCEPT SELECT project_id FROM dest.projection_projects;
    DELETE FROM new_projects WHERE id IN (SELECT id FROM projects WHERE mapped<>id);
    CREATE TEMP TABLE incoming AS SELECT thread_id FROM main.orchestration_v2_projection_threads
      UNION SELECT thread_id FROM main.projection_threads;
    CREATE TEMP TABLE fresh AS SELECT thread_id FROM incoming
      EXCEPT SELECT thread_id FROM dest.orchestration_v2_projection_threads
      EXCEPT SELECT thread_id FROM dest.projection_threads
      EXCEPT SELECT stream_id FROM dest.orchestration_events WHERE aggregate_kind='thread';
    CREATE UNIQUE INDEX fresh_threads ON fresh(thread_id);
    CREATE TEMP TABLE tasks AS SELECT task_id FROM main.scheduled_tasks EXCEPT SELECT task_id FROM dest.scheduled_tasks;
    CREATE TEMP TABLE workflows AS SELECT run_id FROM main.workflow_runs EXCEPT SELECT run_id FROM dest.workflow_runs;
  `);
  const counts = one(`SELECT (SELECT count(*) FROM fresh) AS added,
    (SELECT count(*) FROM incoming)-(SELECT count(*) FROM fresh) AS skipped`);
  // Keep Talos project preferences. Remap structured references, never message text.
  const map = new Map(
    db
      .prepare("SELECT id,mapped FROM projects WHERE id<>mapped")
      .all()
      .map((r) => [r.id, r.mapped]),
  );
  db.function("map_project", (id) => map.get(id) ?? id);
  db.function("map_payload", (raw) => {
    if (!map.size || !raw?.includes('"projectId"')) return raw;
    return JSON.stringify(
      JSON.parse(raw, (key, value) => (key === "projectId" ? (map.get(value) ?? value) : value)),
    );
  });

  function copy(table, where, order = "") {
    const columns = db
      .prepare("SELECT name FROM pragma_table_info(?) WHERE name <> 'sequence'")
      .all(table)
      .map((r) => r.name);
    const values = columns.map((name) => {
      if (name === "project_id") return "map_project(project_id)";
      if (["payload_json", "input_json", "created_from_json"].includes(name))
        return "map_payload(" + name + ")";
      return '"' + name + '"';
    });
    db.exec(`INSERT INTO dest.${table} (${columns.map((c) => '"' + c + '"')})
      SELECT ${values} FROM main.${table} WHERE ${where} ${order}`);
  }
  copy("projection_projects", "project_id IN new_projects");
  const fresh = "thread_id IN fresh";
  // Search indexes, counts and ordinal buckets are maintained by destination triggers.
  for (const table of [
    "projection_threads",
    "projection_thread_messages",
    "projection_thread_sessions",
    "projection_thread_pull_requests",
    "orchestration_v2_legacy_imports",
    "orchestration_v2_turn_item_positions",
    ...[
      "threads",
      "runs",
      "run_attempts",
      "nodes",
      "provider_threads",
      "provider_turns",
      "runtime_requests",
      "messages",
      "plans",
      "turn_items",
      "checkpoint_scopes",
      "checkpoints",
      "context_handoffs",
      "subagents",
      "provider_session_bindings",
    ].map((name) => "orchestration_v2_projection_" + name),
  ])
    copy(table, fresh);
  copy(
    "orchestration_v2_projection_provider_sessions",
    `(${fresh} OR provider_session_id IN
    (SELECT provider_session_id FROM main.orchestration_v2_projection_provider_session_bindings WHERE ${fresh}))
    AND provider_session_id NOT IN (SELECT provider_session_id FROM dest.orchestration_v2_projection_provider_sessions)`,
  );
  copy("orchestration_v2_projection_context_transfers", "target_thread_id IN fresh");
  copy("scheduled_tasks", "task_id IN tasks");
  for (const table of [
    "workflow_runs",
    "workflow_steps",
    "workflow_marks",
    "workflow_run_references",
    "workflow_run_result_previews",
  ])
    copy(table, "run_id IN workflows");
  copy("orchestration_v2_events", fresh, "ORDER BY sequence");
  copy(
    "orchestration_events",
    `(aggregate_kind='thread' AND stream_id IN fresh)
    OR (aggregate_kind='project' AND stream_id IN new_projects)`,
    "ORDER BY sequence",
  );
  db.exec(`UPDATE dest.orchestration_v2_projection_metadata
    SET last_sequence=max(last_sequence,coalesce((SELECT max(sequence) FROM dest.orchestration_events),0))
    WHERE projection_name='thread-projections';
    COMMIT;`);
  if (
    one("PRAGMA dest.integrity_check").integrity_check !== "ok" ||
    one("PRAGMA dest.foreign_key_check")
  )
    throw new Error("Merged history failed validation.");
  return counts;
}
module.exports = { merge };
