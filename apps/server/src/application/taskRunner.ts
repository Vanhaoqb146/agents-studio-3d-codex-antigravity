import type {
  DeskDefinition,
  DeskId,
  DeskVisualState,
  EngineId,
  ServerWsMessage,
  TaskEventRecord,
  TaskRecord,
} from '@agent-studio/shared';
import type {
  ActiveAdapterRun,
  AgentRuntimeAdapter,
  NormalizedTurnEvent,
} from '../adapters/runtimeAdapter.ts';
import type { SharedContextService } from '../context/sharedContextService.ts';
import type { DeskRegistry } from '../domain/deskRegistry.ts';
import type { GitWorkspaceService } from '../git/gitWorkspaceService.ts';
import type { StudioRepository } from '../persistence/studioRepository.ts';

function cleanPreviewText(text: string, limit = 200): string {
  const cleaned = text
    .replace(/\[([^\]]+)\]\((?:file:\/\/\/[^)]+|https?:\/\/[^)]+)\)/g, '$1')
    .replace(/(\*\*|__|`|#{1,6}\s+)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length <= limit ? cleaned : `${cleaned.slice(0, limit - 1)}…`;
}

function formatCleanHandoffSummary(finalSummary: string, fallbackTitle: string): string {
  const cleaned = cleanPreviewText(finalSummary, 280);
  if (cleaned.length >= 12) {
    return cleaned;
  }
  return cleanPreviewText(fallbackTitle, 200) || 'Hoàn tất lượt xử lý';
}

interface ActiveTaskExecution {
  readonly taskId: string;
  readonly deskId: DeskId;
  readonly workspaceId: string;
  readonly handle: ActiveAdapterRun;
  manuallyInterrupted: boolean;
}

export class TaskExecutionRunner {
  private readonly repo: StudioRepository;
  private readonly gitService: GitWorkspaceService;
  private readonly sharedContext: SharedContextService;
  private readonly desks: DeskRegistry;
  private readonly adapters: Record<EngineId, AgentRuntimeAdapter>;
  private readonly emit: (msg: ServerWsMessage) => void;
  private readonly onTaskSettled?: (task: TaskRecord) => void;
  private readonly activeRuns = new Map<string, ActiveTaskExecution>();

  constructor(params: {
    repo: StudioRepository;
    gitService: GitWorkspaceService;
    sharedContext: SharedContextService;
    desks: DeskRegistry;
    adapters: Record<EngineId, AgentRuntimeAdapter>;
    emit: (msg: ServerWsMessage) => void;
    onTaskSettled?: (task: TaskRecord) => void;
  }) {
    this.repo = params.repo;
    this.gitService = params.gitService;
    this.sharedContext = params.sharedContext;
    this.desks = params.desks;
    this.adapters = params.adapters;
    this.emit = params.emit;
    this.onTaskSettled = params.onTaskSettled;
  }

  isTaskRunning(taskId: string): boolean {
    return this.activeRuns.has(taskId);
  }

  isDeskBusy(deskId: DeskId, workspaceId?: string): boolean {
    return Array.from(this.activeRuns.values()).some(
      (run) =>
        run.deskId === deskId && (workspaceId === undefined || run.workspaceId === workspaceId),
    );
  }

  getRunningTaskIdForDesk(deskId: DeskId, workspaceId?: string): string | null {
    const found = Array.from(this.activeRuns.values()).find(
      (run) =>
        run.deskId === deskId && (workspaceId === undefined || run.workspaceId === workspaceId),
    );
    return found?.taskId ?? null;
  }

  listRunningDesksByWorkspace(): Record<string, DeskId[]> {
    const result: Record<string, DeskId[]> = {};
    for (const run of this.activeRuns.values()) {
      const list = result[run.workspaceId] ?? [];
      if (!list.includes(run.deskId)) {
        list.push(run.deskId);
      }
      result[run.workspaceId] = list;
    }
    return result;
  }

  recordEvent(
    taskId: string,
    deskId: DeskId,
    ev: {
      kind: TaskEventRecord['kind'];
      visualState: DeskVisualState;
      summary: string;
      detail: string | null;
    },
  ): void {
    const saved = this.repo.appendTaskEvent({
      taskId,
      deskId,
      kind: ev.kind,
      visualState: ev.visualState,
      summary: ev.summary,
      detail: ev.detail,
      createdAt: new Date().toISOString(),
    });
    this.emit({ type: 'task.event', payload: saved });
  }

  launchTurn(params: {
    initialTask: TaskRecord;
    deskDef: DeskDefinition;
    turnPrompt: string;
    contextCapsule: string | null;
    imageFilePaths: readonly string[];
    fullApproval?: boolean;
    autoOrchestrate?: boolean;
  }): void {
    const { deskDef, turnPrompt, contextCapsule, imageFilePaths, fullApproval, autoOrchestrate } =
      params;
    let currentTask = params.initialTask;
    const adapter = this.adapters[deskDef.engine];

    this.desks.transition(
      deskDef.id,
      {
        visualState: 'thinking',
        activeTaskId: currentTask.id,
        headline: currentTask.title,
        detail: 'Đang khởi tạo tiến trình…',
      },
      currentTask.workspaceId,
    );

    const streamEventsByKey = new Map<string, TaskEventRecord>();
    let lastMessageStreamKey: string | null = null;
    let emittedAnyMessage = false;
    let emittedFatalError = false;
    let pendingFlushRecord: TaskEventRecord | null = null;
    let pendingFlushTimer: ReturnType<typeof setTimeout> | null = null;
    let lastFlushAt = 0;

    const flushPendingStreamUpdate = () => {
      if (pendingFlushTimer) {
        clearTimeout(pendingFlushTimer);
        pendingFlushTimer = null;
      }
      if (!pendingFlushRecord) {
        return;
      }
      const record = pendingFlushRecord;
      pendingFlushRecord = null;
      lastFlushAt = Date.now();
      this.repo.updateTaskEvent(record);
      this.emit({ type: 'task.event', payload: record });
    };

    const upsertTurnEvent = (ev: NormalizedTurnEvent): TaskEventRecord => {
      if (ev.kind === 'message') {
        emittedAnyMessage = true;
      }
      if (ev.kind === 'error' && ev.visualState === 'error') {
        emittedFatalError = true;
      }

      const isFinalResultMerge =
        ev.streamKey === 'agy-final-result' &&
        lastMessageStreamKey !== null &&
        streamEventsByKey.has(lastMessageStreamKey);

      const effectiveKey = isFinalResultMerge ? lastMessageStreamKey! : ev.streamKey;
      const effectiveMode = isFinalResultMerge ? 'replace' : (ev.mergeMode ?? 'replace');

      if (effectiveKey && streamEventsByKey.has(effectiveKey)) {
        const prev = streamEventsByKey.get(effectiveKey)!;
        const nextDetail =
          effectiveMode === 'append_text'
            ? `${prev.detail ?? ''}${ev.detail ?? ''}`
            : (ev.detail ?? prev.detail);
        const nextSummary =
          effectiveMode === 'append_text'
            ? cleanPreviewText(nextDetail ?? '', 200) || '…'
            : cleanPreviewText(ev.summary, 200) || ev.summary;

        const updated: TaskEventRecord = {
          ...prev,
          kind: ev.kind,
          visualState: ev.visualState,
          summary: nextSummary,
          detail: nextDetail,
        };
        streamEventsByKey.set(effectiveKey, updated);

        const shouldFlushNow =
          effectiveMode === 'replace' ||
          ev.visualState === 'done' ||
          Date.now() - lastFlushAt >= 75;

        if (shouldFlushNow) {
          pendingFlushRecord = updated;
          flushPendingStreamUpdate();
        } else {
          pendingFlushRecord = updated;
          if (!pendingFlushTimer) {
            pendingFlushTimer = setTimeout(flushPendingStreamUpdate, 75);
          }
        }
        return updated;
      }

      flushPendingStreamUpdate();
      const saved = this.repo.appendTaskEvent({
        taskId: currentTask.id,
        deskId: deskDef.id,
        kind: ev.kind,
        visualState: ev.visualState,
        summary: cleanPreviewText(ev.summary, 200) || ev.summary,
        detail: ev.detail,
        createdAt: new Date().toISOString(),
      });
      this.emit({ type: 'task.event', payload: saved });

      if (effectiveKey) {
        streamEventsByKey.set(effectiveKey, saved);
        if (ev.kind === 'message') {
          lastMessageStreamKey = effectiveKey;
        }
      }
      return saved;
    };

    let activeExecution: ActiveTaskExecution;
    try {
      const handle = adapter.startTurn({
        taskId: currentTask.id,
        desk: deskDef,
        prompt: turnPrompt,
        workingDirectory: currentTask.gitSummary.workingDirectory,
        isolationMode: currentTask.isolationMode,
        model: currentTask.model,
        effort: currentTask.effort,
        contextCapsule,
        imageFilePaths,
        resumeSessionId: currentTask.sessionThreadId,
        fullApproval,
        autoOrchestrate,
        dryRun: currentTask.dryRun,
        onEvent: (ev) => {
          let taskDirty = false;
          if (ev.sessionThreadId && ev.sessionThreadId !== currentTask.sessionThreadId) {
            currentTask = {
              ...currentTask,
              sessionThreadId: ev.sessionThreadId,
              updatedAt: new Date().toISOString(),
            };
            taskDirty = true;
          }

          if (ev.touchedFiles && ev.touchedFiles.length > 0) {
            const newConflicts: string[] = [];
            for (const filePath of ev.touchedFiles) {
              const ownerDesk = this.sharedContext.checkZoneViolation(
                currentTask.workspacePath,
                deskDef.id,
                filePath,
              );
              if (ownerDesk) {
                newConflicts.push(filePath);
                this.emit({
                  type: 'zone.conflict',
                  payload: {
                    taskId: currentTask.id,
                    deskId: deskDef.id,
                    filePath,
                    ownerDeskId: ownerDesk,
                  },
                });
                flushPendingStreamUpdate();
                this.recordEvent(currentTask.id, deskDef.id, {
                  kind: 'error',
                  visualState: 'waiting_approval',
                  summary: `CẢNH BÁO ĐÈ VÙNG FILE KHÓA: "${filePath}" đang do bàn ${ownerDesk} giữ!`,
                  detail: `Bàn ${deskDef.id} vừa chạm vào file thuộc vùng khóa của ${ownerDesk}. Anh có thể bấm NGẮT NGAY nếu không mong muốn.`,
                });
              }
            }
            if (newConflicts.length > 0) {
              const merged = Array.from(new Set([...currentTask.conflictFiles, ...newConflicts]));
              currentTask = {
                ...currentTask,
                conflictFiles: merged,
                updatedAt: new Date().toISOString(),
              };
              taskDirty = true;
            }
          }

          if (taskDirty) {
            this.repo.updateTask(currentTask);
            this.emit({ type: 'task.updated', payload: currentTask });
          }

          const persisted = upsertTurnEvent(ev);
          // Do not mark the whole desk red ('error') when a mid-turn command/test fails (exit != 0);
          // keep showing active work until the task itself either fails fatally or completes.
          const deskVisual: DeskVisualState =
            ev.visualState === 'done'
              ? 'thinking'
              : ev.visualState === 'error' && ev.kind !== 'error'
                ? 'running_cmd'
                : ev.visualState;
          this.desks.transition(
            deskDef.id,
            {
              visualState: deskVisual,
              activeTaskId: currentTask.id,
              headline: currentTask.title,
              detail: cleanPreviewText(persisted.summary, 160),
            },
            currentTask.workspaceId,
          );
        },
      });

      activeExecution = {
        taskId: currentTask.id,
        deskId: deskDef.id,
        workspaceId: currentTask.workspaceId,
        handle,
        manuallyInterrupted: false,
      };
      this.activeRuns.set(currentTask.id, activeExecution);
    } catch (err) {
      flushPendingStreamUpdate();
      const msg = err instanceof Error ? err.message : String(err);
      this.finalizeFailure(currentTask, deskDef.id, msg);
      return;
    }

    activeExecution.handle.completion
      .then((result) => {
        flushPendingStreamUpdate();
        this.activeRuns.delete(currentTask.id);
        const refreshedGit = this.gitService.refreshGitSummary(currentTask.gitSummary);
        const interrupted = activeExecution.manuallyInterrupted;

        const nextStatus = interrupted ? 'interrupted' : 'completed';
        const nextVisual: DeskVisualState = interrupted ? 'interrupted' : 'done';
        const summaryText = interrupted
          ? 'Đã tạm ngắt — sẵn sàng Nắn hướng hoặc Hủy nhánh'
          : cleanPreviewText(result.finalSummary, 200);

        currentTask = {
          ...currentTask,
          status: nextStatus,
          sessionThreadId: result.sessionThreadId ?? currentTask.sessionThreadId,
          lastOutputSummary: result.finalSummary,
          gitSummary: refreshedGit,
          updatedAt: new Date().toISOString(),
        };
        this.repo.updateTask(currentTask);
        this.emit({ type: 'task.updated', payload: currentTask });

        if (!interrupted) {
          if (currentTask.sessionThreadId && contextCapsule) {
            this.sharedContext.rememberThreadCapsule(
              currentTask.workspacePath,
              deskDef.id,
              currentTask.sessionThreadId,
              contextCapsule,
            );
          }
          try {
            const updatedCtx = this.sharedContext.publishUpdate(currentTask.workspacePath, deskDef.id, {
              summary: formatCleanHandoffSummary(result.finalSummary, currentTask.title),
              touchedFiles: refreshedGit.changedFiles.map((f) => f.path),
            });
            if (currentTask.lockedTargetPaths.length > 0) {
              const unlockedCtx = this.sharedContext.unlockDeskZone(
                currentTask.workspacePath,
                deskDef.id,
              );
              this.desks.syncLockedZones(unlockedCtx.lockedZones, currentTask.workspaceId);
              this.emit({ type: 'context.updated', payload: unlockedCtx });
            } else {
              this.emit({ type: 'context.updated', payload: updatedCtx });
            }
          } catch {
            // Non-fatal if workspace disappeared
          }
        }

        if (interrupted) {
          this.recordEvent(currentTask.id, deskDef.id, {
            kind: 'status',
            visualState: 'interrupted',
            summary: 'Đã tạm ngắt — sẵn sàng nhận chỉ đạo tiếp theo.',
            detail: null,
          });
        } else if (!emittedAnyMessage && result.finalSummary.trim().length > 0) {
          this.recordEvent(currentTask.id, deskDef.id, {
            kind: 'message',
            visualState: 'done',
            summary: summaryText,
            detail: result.finalSummary,
          });
        } else if (lastMessageStreamKey) {
          const lastMsg = streamEventsByKey.get(lastMessageStreamKey);
          if (lastMsg && lastMsg.visualState !== 'done') {
            const finalized: TaskEventRecord = { ...lastMsg, visualState: 'done' };
            streamEventsByKey.set(lastMessageStreamKey, finalized);
            this.repo.updateTaskEvent(finalized);
            this.emit({ type: 'task.event', payload: finalized });
          }
        }

        this.desks.transition(
          deskDef.id,
          {
            visualState: nextVisual,
            activeTaskId: currentTask.id,
            headline: currentTask.title,
            detail: summaryText,
          },
          currentTask.workspaceId,
        );
        this.onTaskSettled?.(currentTask);
      })
      .catch((err) => {
        flushPendingStreamUpdate();
        this.activeRuns.delete(currentTask.id);
        if (activeExecution.manuallyInterrupted) {
          const refreshedGit = this.gitService.refreshGitSummary(currentTask.gitSummary);
          currentTask = {
            ...currentTask,
            status: 'interrupted',
            lastOutputSummary: 'Đã ngắt tiến trình ngay lập tức theo lệnh chỉ huy.',
            gitSummary: refreshedGit,
            updatedAt: new Date().toISOString(),
          };
          this.repo.updateTask(currentTask);
          this.emit({ type: 'task.updated', payload: currentTask });
          this.desks.transition(
            deskDef.id,
            {
              visualState: 'interrupted',
              activeTaskId: currentTask.id,
              headline: currentTask.title,
              detail: 'Đã ngắt — chờ anh Nắn hướng hoặc Hủy nhánh',
            },
            currentTask.workspaceId,
          );
          this.onTaskSettled?.(currentTask);
          return;
        }
        const msg = err instanceof Error ? err.message : String(err);
        this.finalizeFailure(currentTask, deskDef.id, msg, emittedFatalError);
      });
  }

  async interrupt(task: TaskRecord, forceImmediate = false): Promise<void> {
    const running = this.activeRuns.get(task.id);
    if (!running) {
      return;
    }
    running.manuallyInterrupted = true;
    this.recordEvent(task.id, task.deskId, {
      kind: 'status',
      visualState: 'interrupted',
      summary: 'Anh đã bấm NGẮT NGAY — đang dừng toàn bộ cây tiến trình…',
      detail: null,
    });
    await running.handle.interrupt(forceImmediate);
  }

  async shutdownAll(): Promise<void> {
    const running = Array.from(this.activeRuns.values());
    await Promise.allSettled(running.map((item) => item.handle.interrupt(true)));
  }

  private finalizeFailure(
    task: TaskRecord,
    deskId: DeskId,
    errorMessage: string,
    skipErrorEvent = false,
  ): void {
    const refreshedGit = this.gitService.refreshGitSummary(task.gitSummary);
    const failed: TaskRecord = {
      ...task,
      status: 'failed',
      errorMessage,
      lastOutputSummary: errorMessage.slice(0, 300),
      gitSummary: refreshedGit,
      updatedAt: new Date().toISOString(),
    };
    this.repo.updateTask(failed);
    this.emit({ type: 'task.updated', payload: failed });
    if (!skipErrorEvent) {
      this.recordEvent(failed.id, deskId, {
        kind: 'error',
        visualState: 'error',
        summary: errorMessage.slice(0, 200),
        detail: errorMessage,
      });
    }
    this.desks.transition(
      deskId,
      {
        visualState: 'error',
        activeTaskId: failed.id,
        headline: failed.title,
        detail: errorMessage.slice(0, 160),
      },
      failed.workspaceId,
    );
    this.onTaskSettled?.(failed);
  }
}
