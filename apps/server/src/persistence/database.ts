import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

function ensureTaskColumn(db: DatabaseSync, columnName: string, columnDef: string): void {
  const cols = db.prepare(`PRAGMA table_info(tasks)`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === columnName)) {
    db.exec(`ALTER TABLE tasks ADD COLUMN ${columnName} ${columnDef}`);
  }
}

export function openStudioDatabase(dbPath: string): DatabaseSync {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      path TEXT NOT NULL UNIQUE,
      current_branch TEXT NOT NULL,
      is_git_repo INTEGER NOT NULL DEFAULT 1,
      last_used_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS desk_settings (
      desk_id TEXT PRIMARY KEY,
      model TEXT,
      effort TEXT NOT NULL DEFAULT 'high'
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      workspace_path TEXT NOT NULL,
      desk_id TEXT NOT NULL,
      engine TEXT NOT NULL,
      title TEXT NOT NULL,
      prompt TEXT NOT NULL,
      isolation_mode TEXT NOT NULL,
      model TEXT,
      effort TEXT,
      status TEXT NOT NULL,
      session_thread_id TEXT,
      source_task_id TEXT,
      last_output_summary TEXT NOT NULL DEFAULT '',
      error_message TEXT,
      git_summary_json TEXT NOT NULL,
      locked_paths_json TEXT NOT NULL DEFAULT '[]',
      conflict_files_json TEXT NOT NULL DEFAULT '[]',
      attached_images_json TEXT NOT NULL DEFAULT '[]',
      dry_run INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_workspace_updated
      ON tasks(workspace_id, updated_at DESC);

    CREATE TABLE IF NOT EXISTS task_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id TEXT NOT NULL,
      desk_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      visual_state TEXT NOT NULL,
      summary TEXT NOT NULL,
      detail TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_task_events_task_id
      ON task_events(task_id, id ASC);
  `);

  // Idempotent column migrations for existing databases
  ensureTaskColumn(db, 'model', 'TEXT');
  ensureTaskColumn(db, 'effort', 'TEXT');
  ensureTaskColumn(db, 'locked_paths_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureTaskColumn(db, 'conflict_files_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureTaskColumn(db, 'attached_images_json', "TEXT NOT NULL DEFAULT '[]'");

  // Migrate legacy 4-desk IDs cleanly to the 3-desk model
  db.exec(`
    UPDATE tasks SET desk_id = 'agy-lead' WHERE desk_id IN ('agy-architect', 'agy-ui-builder');
    UPDATE tasks SET desk_id = 'codex-qa' WHERE desk_id = 'codex-reviewer';
    UPDATE task_events SET desk_id = 'agy-lead' WHERE desk_id IN ('agy-architect', 'agy-ui-builder');
    UPDATE task_events SET desk_id = 'codex-qa' WHERE desk_id = 'codex-reviewer';
    UPDATE tasks SET isolation_mode = 'shared-lock' WHERE isolation_mode = 'direct-write';
  `);

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE tasks
     SET status = 'interrupted',
         error_message = COALESCE(error_message, 'Server restarted while task was running'),
         updated_at = ?
     WHERE status = 'running'`,
  ).run(now);

  return db;
}
