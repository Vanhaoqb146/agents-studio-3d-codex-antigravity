import crypto from 'node:crypto';
import type {
  EngineId,
  NativeCodexSessionItem,
  SharedContextSnapshot,
  TaskEventRecord,
  WorkspaceRecord,
} from '@agent-studio/shared';
import { listNativeAntigravitySessions } from '../adapters/antigravityNativeHistory.ts';
import { readNativeAntigravityEvents } from '../adapters/antigravityTranscriptReader.ts';
import { listNativeCodexSessions, readNativeCodexEvents } from '../codex/nativeHistoryService.ts';
import type { SharedContextService } from '../context/sharedContextService.ts';
import type { DeskRegistry } from '../domain/deskRegistry.ts';
import type { GitWorkspaceService } from '../git/gitWorkspaceService.ts';
import type { StudioRepository } from '../persistence/studioRepository.ts';

/**
 * Owns workspace registry state (multi-project resolution, active workspace fallback,
 * shared context synchronization) and native session/file lookups.
 */
export class WorkspaceSessionService {
  private readonly repo: StudioRepository;
  private readonly gitService: GitWorkspaceService;
  private readonly sharedContext: SharedContextService;
  private readonly desks: DeskRegistry;
  private activeWorkspaceId: string | null = null;

  constructor(params: {
    repo: StudioRepository;
    gitService: GitWorkspaceService;
    sharedContext: SharedContextService;
    desks: DeskRegistry;
    defaultWorkspacePath?: string;
  }) {
    this.repo = params.repo;
    this.gitService = params.gitService;
    this.sharedContext = params.sharedContext;
    this.desks = params.desks;

    const existing = this.repo.listWorkspaces();
    if (existing[0]) {
      this.activeWorkspaceId = existing[0].id;
    } else if (params.defaultWorkspacePath) {
      try {
        this.activeWorkspaceId = this.registerWorkspace(params.defaultWorkspacePath).workspace.id;
      } catch {
        // Optional seed directory unavailable
      }
    }
    this.syncWorkspaceContext(this.resolveTargetWorkspace());
  }

  resolveActiveWorkspace(): WorkspaceRecord | null {
    const workspaces = this.repo.listWorkspaces();
    const active =
      workspaces.find((w) => w.id === this.activeWorkspaceId) ?? workspaces[0] ?? null;
    if (active && this.activeWorkspaceId !== active.id) {
      this.activeWorkspaceId = active.id;
    }
    return active;
  }

  resolveTargetWorkspace(workspaceId?: string): WorkspaceRecord | null {
    if (workspaceId && workspaceId.trim().length > 0) {
      const explicit = this.repo.getWorkspaceById(workspaceId.trim());
      if (explicit) {
        return explicit;
      }
    }
    return this.resolveActiveWorkspace();
  }

  resolveWorkspaceByPathOrId(opts: {
    workspaceId?: string;
    workspacePath?: string;
    activate?: boolean;
  }): WorkspaceRecord | null {
    if (opts.workspacePath && opts.workspacePath.trim().length > 0) {
      return this.registerWorkspace(opts.workspacePath, { activate: opts.activate ?? false })
        .workspace;
    }
    return this.resolveTargetWorkspace(opts.workspaceId);
  }

  registerWorkspace(
    folderPath: string,
    options?: { activate?: boolean },
  ): { workspace: WorkspaceRecord; activated: boolean } {
    const inspected = this.gitService.inspectDirectory(folderPath);
    const saved = this.repo.upsertWorkspace({
      id: crypto.randomUUID(),
      name: inspected.name,
      path: inspected.resolvedPath,
      currentBranch: inspected.currentBranch,
      isGitRepo: inspected.isGitRepo,
      lastUsedAt: new Date().toISOString(),
    });
    const activated = options?.activate !== false;
    if (activated) {
      this.activeWorkspaceId = saved.id;
    }
    this.syncWorkspaceContext(saved);
    return { workspace: saved, activated };
  }

  selectWorkspace(workspaceId: string): WorkspaceRecord {
    const ws = this.repo.getWorkspaceById(workspaceId);
    if (!ws) {
      throw new Error('Không tìm thấy dự án được chọn.');
    }
    const refreshed = this.gitService.inspectDirectory(ws.path);
    const updated = this.repo.upsertWorkspace({
      ...ws,
      currentBranch: refreshed.currentBranch,
      isGitRepo: refreshed.isGitRepo,
      lastUsedAt: new Date().toISOString(),
    });
    this.activeWorkspaceId = updated.id;
    this.syncWorkspaceContext(updated);
    return updated;
  }

  getAllowedWorkspaceRoots(): string[] {
    return this.repo.listWorkspaces().map((w) => w.path);
  }

  getReferencedTaskTexts(): string[] {
    const tasks = this.repo.listTasks(undefined, 20);
    const texts: string[] = [];
    for (const t of tasks) {
      texts.push(t.prompt, t.lastOutputSummary, ...t.attachedImages);
      for (const ev of this.repo.listTaskEvents(t.id, 60)) {
        texts.push(ev.summary);
        if (ev.detail) {
          texts.push(ev.detail);
        }
      }
    }
    return texts;
  }

  syncWorkspaceContext(target: WorkspaceRecord | null): SharedContextSnapshot | null {
    if (!target) {
      return null;
    }
    try {
      const ctx = this.sharedContext.readSnapshot(target.path);
      this.desks.syncLockedZones(ctx.lockedZones, target.id);
      return ctx;
    } catch {
      return null;
    }
  }

  getNativeCodexSessions(workspacePath?: string): NativeCodexSessionItem[] {
    return listNativeCodexSessions(workspacePath, 35);
  }

  getNativeAgySessions(workspacePath?: string): NativeCodexSessionItem[] {
    return listNativeAntigravitySessions(workspacePath, 35);
  }

  getNativeSessionEvents(
    engine: EngineId,
    threadId: string,
  ): { threadId: string; linkedTaskId: string | null; events: TaskEventRecord[] } {
    const matchedTask = this.repo
      .listTasks(undefined, 100)
      .find((t) => t.engine === engine && t.sessionThreadId === threadId);
    if (matchedTask) {
      return {
        threadId,
        linkedTaskId: matchedTask.id,
        events: this.repo.listTaskEvents(matchedTask.id),
      };
    }

    const events =
      engine === 'antigravity'
        ? readNativeAntigravityEvents(threadId)
        : readNativeCodexEvents(threadId);
    return {
      threadId,
      linkedTaskId: null,
      events,
    };
  }
}
