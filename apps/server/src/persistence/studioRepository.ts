import type { DatabaseSync } from 'node:sqlite';
import type {
  AgentActivityKind,
  DeskId,
  DeskModelConfig,
  DeskVisualState,
  EngineId,
  IsolationMode,
  ReasoningEffort,
  TaskEventRecord,
  TaskGitSummary,
  TaskRecord,
  TaskStatus,
  WorkspaceRecord,
} from '@agent-studio/shared';

interface WorkspaceRow {
  id: string;
  name: string;
  path: string;
  current_branch: string;
  is_git_repo: number;
  last_used_at: string;
}

interface DeskSettingRow {
  desk_id: DeskId;
  model: string | null;
  effort: ReasoningEffort;
}

interface TaskRow {
  id: string;
  workspace_id: string;
  workspace_path: string;
  desk_id: DeskId;
  engine: EngineId;
  title: string;
  prompt: string;
  isolation_mode: IsolationMode;
  model: string | null;
  effort: ReasoningEffort | null;
  status: TaskStatus;
  session_thread_id: string | null;
  source_task_id: string | null;
  last_output_summary: string;
  error_message: string | null;
  git_summary_json: string;
  locked_paths_json: string;
  conflict_files_json: string;
  attached_images_json: string;
  dry_run: number;
  created_at: string;
  updated_at: string;
}

interface TaskEventRow {
  id: number;
  task_id: string;
  desk_id: DeskId;
  kind: AgentActivityKind;
  visual_state: DeskVisualState;
  summary: string;
  detail: string | null;
  created_at: string;
}

function safeParseStringArray(raw: string | undefined | null): string[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function mapWorkspaceRow(row: WorkspaceRow): WorkspaceRecord {
  return {
    id: row.id,
    name: row.name,
    path: row.path,
    currentBranch: row.current_branch,
    isGitRepo: row.is_git_repo === 1,
    lastUsedAt: row.last_used_at,
  };
}

function mapTaskRow(row: TaskRow): TaskRecord {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    workspacePath: row.workspace_path,
    deskId: row.desk_id,
    engine: row.engine,
    title: row.title,
    prompt: row.prompt,
    isolationMode: row.isolation_mode,
    model: row.model ?? null,
    effort: row.effort ?? null,
    status: row.status,
    sessionThreadId: row.session_thread_id,
    sourceTaskId: row.source_task_id,
    lastOutputSummary: row.last_output_summary,
    errorMessage: row.error_message,
    gitSummary: JSON.parse(row.git_summary_json) as TaskGitSummary,
    lockedTargetPaths: safeParseStringArray(row.locked_paths_json),
    conflictFiles: safeParseStringArray(row.conflict_files_json),
    attachedImages: safeParseStringArray(row.attached_images_json),
    dryRun: row.dry_run === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapEventRow(row: TaskEventRow): TaskEventRecord {
  return {
    id: row.id,
    taskId: row.task_id,
    deskId: row.desk_id,
    kind: row.kind,
    visualState: row.visual_state,
    summary: row.summary,
    detail: row.detail,
    createdAt: row.created_at,
  };
}

export class StudioRepository {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  getDeskSettings(): Map<DeskId, DeskModelConfig> {
    const rows = this.db
      .prepare(`SELECT desk_id, model, effort FROM desk_settings`)
      .all() as unknown as DeskSettingRow[];
    const map = new Map<DeskId, DeskModelConfig>();
    for (const row of rows) {
      map.set(row.desk_id, { model: row.model, effort: row.effort });
    }
    return map;
  }

  upsertDeskSetting(deskId: DeskId, config: DeskModelConfig): void {
    this.db
      .prepare(
        `INSERT INTO desk_settings (desk_id, model, effort)
         VALUES (?, ?, ?)
         ON CONFLICT(desk_id) DO UPDATE SET
           model = excluded.model,
           effort = excluded.effort`,
      )
      .run(deskId, config.model, config.effort);
  }

  upsertWorkspace(workspace: WorkspaceRecord): WorkspaceRecord {
    this.db
      .prepare(
        `INSERT INTO workspaces (id, name, path, current_branch, is_git_repo, last_used_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(path) DO UPDATE SET
           name = excluded.name,
           current_branch = excluded.current_branch,
           is_git_repo = excluded.is_git_repo,
           last_used_at = excluded.last_used_at`,
      )
      .run(
        workspace.id,
        workspace.name,
        workspace.path,
        workspace.currentBranch,
        workspace.isGitRepo ? 1 : 0,
        workspace.lastUsedAt,
      );

    const saved = this.db
      .prepare(`SELECT * FROM workspaces WHERE path = ?`)
      .get(workspace.path) as unknown as WorkspaceRow;
    return mapWorkspaceRow(saved);
  }

  listWorkspaces(): WorkspaceRecord[] {
    const rows = this.db
      .prepare(`SELECT * FROM workspaces ORDER BY last_used_at DESC`)
      .all() as unknown as WorkspaceRow[];
    return rows.map(mapWorkspaceRow);
  }

  getWorkspaceById(id: string): WorkspaceRecord | null {
    const row = this.db
      .prepare(`SELECT * FROM workspaces WHERE id = ?`)
      .get(id) as unknown as WorkspaceRow | undefined;
    return row ? mapWorkspaceRow(row) : null;
  }

  insertTask(task: TaskRecord): TaskRecord {
    this.db
      .prepare(
        `INSERT INTO tasks (
          id, workspace_id, workspace_path, desk_id, engine, title, prompt,
          isolation_mode, model, effort, status, session_thread_id, source_task_id,
          last_output_summary, error_message, git_summary_json,
          locked_paths_json, conflict_files_json, attached_images_json,
          dry_run, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        task.id,
        task.workspaceId,
        task.workspacePath,
        task.deskId,
        task.engine,
        task.title,
        task.prompt,
        task.isolationMode,
        task.model,
        task.effort,
        task.status,
        task.sessionThreadId,
        task.sourceTaskId,
        task.lastOutputSummary,
        task.errorMessage,
        JSON.stringify(task.gitSummary),
        JSON.stringify(task.lockedTargetPaths),
        JSON.stringify(task.conflictFiles),
        JSON.stringify(task.attachedImages),
        task.dryRun ? 1 : 0,
        task.createdAt,
        task.updatedAt,
      );
    return task;
  }

  updateTask(task: TaskRecord): TaskRecord {
    this.db
      .prepare(
        `UPDATE tasks SET
          prompt = ?,
          model = ?,
          effort = ?,
          status = ?,
          session_thread_id = ?,
          last_output_summary = ?,
          error_message = ?,
          git_summary_json = ?,
          locked_paths_json = ?,
          conflict_files_json = ?,
          attached_images_json = ?,
          updated_at = ?
         WHERE id = ?`,
      )
      .run(
        task.prompt,
        task.model,
        task.effort,
        task.status,
        task.sessionThreadId,
        task.lastOutputSummary,
        task.errorMessage,
        JSON.stringify(task.gitSummary),
        JSON.stringify(task.lockedTargetPaths),
        JSON.stringify(task.conflictFiles),
        JSON.stringify(task.attachedImages),
        task.updatedAt,
        task.id,
      );
    return task;
  }

  getTaskById(id: string): TaskRecord | null {
    const row = this.db
      .prepare(`SELECT * FROM tasks WHERE id = ?`)
      .get(id) as unknown as TaskRow | undefined;
    return row ? mapTaskRow(row) : null;
  }

  listTasks(workspaceId?: string, limit = 40): TaskRecord[] {
    const rows = workspaceId
      ? (this.db
          .prepare(`SELECT * FROM tasks WHERE workspace_id = ? ORDER BY updated_at DESC LIMIT ?`)
          .all(workspaceId, limit) as unknown as TaskRow[])
      : (this.db
          .prepare(`SELECT * FROM tasks ORDER BY updated_at DESC LIMIT ?`)
          .all(limit) as unknown as TaskRow[]);
    return rows.map(mapTaskRow);
  }

  appendTaskEvent(input: Omit<TaskEventRecord, 'id'>): TaskEventRecord {
    const res = this.db
      .prepare(
        `INSERT INTO task_events (task_id, desk_id, kind, visual_state, summary, detail, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.taskId,
        input.deskId,
        input.kind,
        input.visualState,
        input.summary,
        input.detail,
        input.createdAt,
      );
    return {
      ...input,
      id: Number(res.lastInsertRowid),
    };
  }

  updateTaskEvent(event: TaskEventRecord): TaskEventRecord {
    this.db
      .prepare(
        `UPDATE task_events
         SET kind = ?, visual_state = ?, summary = ?, detail = ?, created_at = ?
         WHERE id = ?`,
      )
      .run(
        event.kind,
        event.visualState,
        event.summary,
        event.detail,
        event.createdAt,
        event.id,
      );
    return event;
  }

  listTaskEvents(taskId: string, limit = 200): TaskEventRecord[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM (
           SELECT * FROM task_events WHERE task_id = ? ORDER BY id DESC LIMIT ?
         ) ORDER BY id ASC`,
      )
      .all(taskId, limit) as unknown as TaskEventRow[];
    return rows.map(mapEventRow);
  }
}
