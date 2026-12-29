import crypto from 'node:crypto';
import type {
  AntigravityLiveSessionPulse,
  CreateTaskPayload,
  CrossReviewPayload,
  DeskId,
  DeskLiveState,
  EngineId,
  ModelCatalogInfo,
  NativeCodexSessionItem,
  PublishContextPayload,
  RuntimeHealthReport,
  ServerWsMessage,
  SharedContextSnapshot,
  SteerTaskPayload,
  StudioSnapshot,
  TaskEventRecord,
  TaskRecord,
  UpdateDeskModelPayload,
  WorkspaceRecord,
} from '@agent-studio/shared';
import { AntigravityRuntimeAdapter } from '../adapters/antigravityAdapter.ts';
import { readRecentAntigravityAppPulses } from '../adapters/antigravityAppBridge.ts';
import { listNativeAntigravitySessions } from '../adapters/antigravityNativeHistory.ts';
import { readNativeAntigravityEvents } from '../adapters/antigravityTranscriptReader.ts';
import { CodexRuntimeAdapter } from '../adapters/codexAdapter.ts';
import { inspectRuntimeHealth, type AgentRuntimeAdapter } from '../adapters/runtimeAdapter.ts';
import { readLocalModelCatalog } from '../codex/modelCatalogService.ts';
import { listNativeCodexSessions, readNativeCodexEvents } from '../codex/nativeHistoryService.ts';
import { SharedContextService } from '../context/sharedContextService.ts';
import { DeskRegistry } from '../domain/deskRegistry.ts';
import { GitWorkspaceService } from '../git/gitWorkspaceService.ts';
import type { StudioRepository } from '../persistence/studioRepository.ts';
import { TaskExecutionRunner } from './taskRunner.ts';
import { WorktreeReviewCoordinator } from './worktreeLifecycle.ts';

function deriveTaskTitle(prompt: string, explicitTitle?: string): string {
  if (explicitTitle && explicitTitle.trim().length > 0) {
    return explicitTitle.trim().slice(0, 90);
  }
  const firstLine = prompt.split(/\r?\n/)[0]?.trim() ?? 'Nhiệm vụ mới';
  return firstLine.length <= 72 ? firstLine : `${firstLine.slice(0, 71)}…`;
}

export class StudioOrchestrator {
  private readonly repo: StudioRepository;
  private readonly gitService: GitWorkspaceService;
  private readonly sharedContext: SharedContextService;
  private readonly desks: DeskRegistry;
  private readonly runner: TaskExecutionRunner;
  private readonly worktreeCoordinator: WorktreeReviewCoordinator;
  private readonly listeners = new Set<(msg: ServerWsMessage) => void>();

  private activeWorkspaceId: string | null = null;
  private runtimeHealth: RuntimeHealthReport;
  private modelCatalog: ModelCatalogInfo;
  private liveAppPulses: AntigravityLiveSessionPulse[] = [];

  constructor(params: {
    repo: StudioRepository;
    gitService?: GitWorkspaceService;
    sharedContext?: SharedContextService;
    adapters?: Partial<Record<EngineId, AgentRuntimeAdapter>>;
    defaultWorkspacePath?: string;
  }) {
    this.repo = params.repo;
    this.gitService = params.gitService ?? new GitWorkspaceService();
    this.sharedContext = params.sharedContext ?? new SharedContextService();
    this.modelCatalog = readLocalModelCatalog();
    this.desks = new DeskRegistry(
      (desk) => this.emit({ type: 'desk.updated', payload: desk }),
      this.modelCatalog,
      this.repo.getDeskSettings(),
    );
    this.runner = new TaskExecutionRunner({
      repo: this.repo,
      gitService: this.gitService,
      sharedContext: this.sharedContext,
      desks: this.desks,
      adapters: {
        antigravity: params.adapters?.antigravity ?? new AntigravityRuntimeAdapter(),
        codex: params.adapters?.codex ?? new CodexRuntimeAdapter(),
      },
      emit: (msg) => this.emit(msg),
    });
    this.worktreeCoordinator = new WorktreeReviewCoordinator({
      repo: this.repo,
      gitService: this.gitService,
      desks: this.desks,
      runner: this.runner,
      emit: (msg) => this.emit(msg),
    });

    this.runtimeHealth = inspectRuntimeHealth();
    this.liveAppPulses = readRecentAntigravityAppPulses();

    const existing = this.repo.listWorkspaces();
    if (existing[0]) {
      this.activeWorkspaceId = existing[0].id;
    } else if (params.defaultWorkspacePath) {
      try {
        this.activeWorkspaceId = this.registerWorkspace(params.defaultWorkspacePath).id;
      } catch {
        // Optional seed directory unavailable
      }
    }
    this.syncActiveWorkspaceContext();
  }

  subscribe(listener: (msg: ServerWsMessage) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(msg: ServerWsMessage): void {
    for (const listener of this.listeners) {
      listener(msg);
    }
  }

  private resolveActiveWorkspace(): WorkspaceRecord | null {
    const workspaces = this.repo.listWorkspaces();
    const active =
      workspaces.find((w) => w.id === this.activeWorkspaceId) ?? workspaces[0] ?? null;
    if (active && this.activeWorkspaceId !== active.id) {
      this.activeWorkspaceId = active.id;
    }
    return active;
  }

  private syncActiveWorkspaceContext(): SharedContextSnapshot | null {
    const active = this.resolveActiveWorkspace();
    if (!active) {
      return null;
    }
    try {
      const ctx = this.sharedContext.readSnapshot(active.path);
      this.desks.syncLockedZones(ctx.lockedZones);
      return ctx;
    } catch {
      return null;
    }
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

  getSnapshot(): StudioSnapshot {
    const workspaces = this.repo.listWorkspaces();
    const activeWorkspace = this.resolveActiveWorkspace();
    const sharedContext = this.syncActiveWorkspaceContext();
    const nativeCodexSessions = listNativeCodexSessions(activeWorkspace?.path, 35);
    const nativeAgySessions = listNativeAntigravitySessions(activeWorkspace?.path, 35);

    return {
      activeWorkspace,
      workspaces,
      desks: this.desks.listStates(),
      tasks: this.repo.listTasks(activeWorkspace?.id, 35),
      runtimeHealth: this.runtimeHealth,
      liveAppPulses: this.liveAppPulses,
      modelCatalog: this.modelCatalog,
      sharedContext,
      nativeCodexSessions,
      nativeAgySessions,
    };
  }

  getNativeCodexSessions(): NativeCodexSessionItem[] {
    const active = this.resolveActiveWorkspace();
    return listNativeCodexSessions(active?.path, 35);
  }

  getNativeAgySessions(): NativeCodexSessionItem[] {
    const active = this.resolveActiveWorkspace();
    return listNativeAntigravitySessions(active?.path, 35);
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

  getSharedContext(): SharedContextSnapshot | null {
    return this.syncActiveWorkspaceContext();
  }

  publishContext(
    payload: PublishContextPayload,
    fromDeskId: DeskId = 'agy-lead',
  ): SharedContextSnapshot {
    let targetWorkspace = this.resolveActiveWorkspace();
    if (payload.workspacePath && payload.workspacePath.trim().length > 0) {
      targetWorkspace = this.registerWorkspace(payload.workspacePath);
    }
    if (!targetWorkspace) {
      throw new Error('Chưa có dự án nào đang mở để ghi Ngữ cảnh Chung.');
    }

    const updated = this.sharedContext.publishUpdate(targetWorkspace.path, fromDeskId, payload);
    this.desks.syncLockedZones(updated.lockedZones);
    this.emit({ type: 'context.updated', payload: updated });

    if (fromDeskId === 'agy-lead') {
      this.desks.transition('agy-lead', {
        visualState: payload.visualState ?? 'editing',
        activeTaskId: null,
        headline: payload.headline?.trim() || 'Đang đồng bộ từ Antigravity App',
        detail: payload.summary.slice(0, 180),
      });
    }
    return updated;
  }

  unlockDeskZone(deskId: DeskId): SharedContextSnapshot {
    const active = this.resolveActiveWorkspace();
    if (!active) {
      throw new Error('Chưa có dự án đang mở.');
    }
    const updated = this.sharedContext.unlockDeskZone(active.path, deskId);
    this.desks.syncLockedZones(updated.lockedZones);
    this.emit({ type: 'context.updated', payload: updated });
    return updated;
  }

  updateDeskModel(deskId: DeskId, payload: UpdateDeskModelPayload): DeskLiveState {
    this.repo.upsertDeskSetting(deskId, { model: payload.model, effort: payload.effort });
    return this.desks.setModelConfig(deskId, { model: payload.model, effort: payload.effort });
  }

  refreshHealthAndPulses(): RuntimeHealthReport {
    this.runtimeHealth = inspectRuntimeHealth();
    this.modelCatalog = readLocalModelCatalog();
    this.liveAppPulses = readRecentAntigravityAppPulses();
    this.emit({ type: 'snapshot', payload: this.getSnapshot() });
    return this.runtimeHealth;
  }

  refreshPulsesOnly(): void {
    this.liveAppPulses = readRecentAntigravityAppPulses();
    this.emit({ type: 'app.pulses', payload: this.liveAppPulses });
  }

  registerWorkspace(folderPath: string): WorkspaceRecord {
    const inspected = this.gitService.inspectDirectory(folderPath);
    const saved = this.repo.upsertWorkspace({
      id: crypto.randomUUID(),
      name: inspected.name,
      path: inspected.resolvedPath,
      currentBranch: inspected.currentBranch,
      isGitRepo: inspected.isGitRepo,
      lastUsedAt: new Date().toISOString(),
    });
    this.activeWorkspaceId = saved.id;
    this.syncActiveWorkspaceContext();
    this.emit({ type: 'snapshot', payload: this.getSnapshot() });
    return saved;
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
    this.syncActiveWorkspaceContext();
    this.emit({ type: 'snapshot', payload: this.getSnapshot() });
    return updated;
  }

  listTaskEvents(taskId: string): TaskEventRecord[] {
    return this.repo.listTaskEvents(taskId);
  }

  resetDeskIfIdle(deskId: DeskId): DeskLiveState {
    if (this.runner.isDeskBusy(deskId)) {
      throw new Error('Bàn này đang chạy tác vụ, hãy bấm NGẮT trước khi làm mới bàn.');
    }
    return this.desks.resetToIdle(deskId);
  }

  createAndStartTask(payload: CreateTaskPayload, sourceTaskId: string | null = null): TaskRecord {
    const workspace =
      (payload.workspaceId ? this.repo.getWorkspaceById(payload.workspaceId) : null) ??
      this.resolveActiveWorkspace();
    if (!workspace) {
      throw new Error('Vui lòng chọn một thư mục Dự án hợp lệ trước khi giao việc.');
    }
    const deskState = this.desks.getState(payload.deskId);
    const deskDef = deskState.definition;
    if (this.runner.isDeskBusy(deskDef.id)) {
      throw new Error(
        `Bàn "${deskDef.title}" đang thực thi một task khác. Anh hãy chờ xong hoặc bấm NGẮT NGAY để chuyển việc.`,
      );
    }

    const taskId = crypto.randomUUID();
    const isolationMode = payload.isolationMode ?? deskDef.defaultIsolation;
    const model = payload.model !== undefined ? payload.model : deskState.modelConfig.model;
    const effort = payload.effort ?? deskState.modelConfig.effort;

    const gitSummary = this.gitService.prepareTaskWorkspace({
      workspacePath: workspace.path,
      baseBranch: workspace.currentBranch,
      isGitRepo: workspace.isGitRepo,
      deskId: deskDef.id,
      taskId,
      isolationMode,
    });

    const imagePaths = this.sharedContext.savePastedImages(
      workspace.path,
      taskId,
      payload.imageBase64List,
    );

    const lockedTargetPaths = (payload.targetPaths ?? [])
      .map((p) => p.trim())
      .filter((p) => p.length > 0);
    if (lockedTargetPaths.length > 0) {
      const updatedCtx = this.sharedContext.publishUpdate(workspace.path, deskDef.id, {
        summary: `Khóa vùng làm việc cho task "${deriveTaskTitle(payload.prompt, payload.title)}"`,
        lockedPaths: lockedTargetPaths,
      });
      this.desks.syncLockedZones(updatedCtx.lockedZones);
      this.emit({ type: 'context.updated', payload: updatedCtx });
    }

    const shouldInjectContext = payload.injectSharedContext ?? true;
    const contextCapsule = shouldInjectContext
      ? this.sharedContext.buildCompactContextCapsule(workspace.path, deskDef.id)
      : null;

    const now = new Date().toISOString();
    const task: TaskRecord = {
      id: taskId,
      workspaceId: workspace.id,
      workspacePath: workspace.path,
      deskId: deskDef.id,
      engine: deskDef.engine,
      title: deriveTaskTitle(payload.prompt, payload.title),
      prompt: payload.prompt.trim(),
      isolationMode,
      model,
      effort,
      status: 'running',
      sessionThreadId: payload.resumeThreadId ?? null,
      sourceTaskId,
      lastOutputSummary: 'Đang khởi động phiên làm việc…',
      errorMessage: null,
      gitSummary,
      lockedTargetPaths,
      conflictFiles: [],
      attachedImages: imagePaths,
      dryRun: Boolean(payload.dryRun),
      createdAt: now,
      updatedAt: now,
    };

    this.repo.insertTask(task);
    this.emit({ type: 'task.updated', payload: task });
    this.runner.recordEvent(task.id, task.deskId, {
      kind: 'system',
      visualState: 'thinking',
      summary: task.prompt.slice(0, 200),
      detail:
        imagePaths.length > 0
          ? `${task.prompt}\n\n[Đính kèm ${imagePaths.length} ảnh chụp màn hình]`
          : task.prompt,
    });
    this.runner.launchTurn({
      initialTask: task,
      deskDef,
      turnPrompt: task.prompt,
      contextCapsule,
      imageFilePaths: imagePaths,
      fullApproval: payload.fullApproval,
      autoOrchestrate: payload.autoOrchestrate,
    });
    return task;
  }

  waitForTaskSettled(
    taskId: string,
    timeoutMs = 180_000,
  ): Promise<{ timedOut: boolean; task: TaskRecord }> {
    return this.worktreeCoordinator.waitForTaskSettled(taskId, timeoutMs, (fn) =>
      this.subscribe(fn),
    );
  }

  async interruptTask(taskId: string, forceImmediate = false): Promise<TaskRecord> {
    const task = this.repo.getTaskById(taskId);
    if (!task) {
      throw new Error('Không tìm thấy task cần ngắt.');
    }
    await this.runner.interrupt(task, forceImmediate);
    return this.repo.getTaskById(taskId) ?? task;
  }

  async interruptDesk(deskId: DeskId, forceImmediate = false): Promise<TaskRecord | null> {
    const runningTaskId = this.runner.getRunningTaskIdForDesk(deskId);
    if (!runningTaskId) {
      return null;
    }
    return this.interruptTask(runningTaskId, forceImmediate);
  }

  steerTask(taskId: string, payload: SteerTaskPayload): TaskRecord {
    const existing = this.repo.getTaskById(taskId);
    if (!existing) {
      throw new Error('Không tìm thấy task để nắn hướng.');
    }
    if (this.runner.isTaskRunning(taskId)) {
      throw new Error('Task vẫn đang chạy — hãy bấm NGẮT NGAY trước khi gửi chỉ đạo nắn hướng.');
    }
    if (this.runner.isDeskBusy(existing.deskId)) {
      throw new Error('Bàn này đang bận chạy một task khác.');
    }
    const deskState = this.desks.getState(existing.deskId);
    const deskDef = deskState.definition;
    const instruction = payload.instruction.trim();
    const newImages = this.sharedContext.savePastedImages(
      existing.workspacePath,
      `${existing.id.slice(0, 6)}-${Date.now().toString(36)}`,
      payload.imageBase64List,
    );

    const updatedTask: TaskRecord = {
      ...existing,
      model: payload.model !== undefined ? payload.model : existing.model,
      effort: payload.effort ?? existing.effort,
      attachedImages: [...existing.attachedImages, ...newImages],
      status: 'running',
      errorMessage: null,
      lastOutputSummary: `Đang thực thi chỉ đạo nắn hướng: ${instruction.slice(0, 90)}`,
      updatedAt: new Date().toISOString(),
    };

    this.repo.updateTask(updatedTask);
    this.emit({ type: 'task.updated', payload: updatedTask });
    this.runner.recordEvent(updatedTask.id, updatedTask.deskId, {
      kind: 'system',
      visualState: 'thinking',
      summary: instruction.slice(0, 200),
      detail:
        newImages.length > 0
          ? `${instruction}\n\n[Đính kèm ${newImages.length} ảnh chụp màn hình]`
          : instruction,
    });

    const steerPrompt = existing.sessionThreadId
      ? instruction
      : `${existing.prompt}\n\n[CHỈ ĐẠO NẮN HƯỚNG BỔ SUNG TỪ ANH — ƯU TIÊN TUÂN THỦ]:\n${instruction}`;

    this.runner.launchTurn({
      initialTask: updatedTask,
      deskDef,
      turnPrompt: steerPrompt,
      contextCapsule: null,
      imageFilePaths: newImages,
      fullApproval: payload.fullApproval,
      autoOrchestrate: payload.autoOrchestrate,
    });
    return updatedTask;
  }

  sendToCrossReview(sourceTaskId: string, payload: CrossReviewPayload = {}): TaskRecord {
    const { source, reviewerDeskId, reviewBrief } = this.worktreeCoordinator.buildCrossReviewBrief(
      sourceTaskId,
      payload,
    );
    return this.createAndStartTask(
      {
        workspaceId: source.workspaceId,
        deskId: reviewerDeskId,
        title: `QA Khớp nối: ${source.title}`,
        prompt: reviewBrief,
        isolationMode: 'direct-readonly',
        dryRun: source.dryRun,
      },
      source.id,
    );
  }

  getTaskDiff(taskId: string): { task: TaskRecord; diff: string } {
    return this.worktreeCoordinator.getTaskDiff(taskId);
  }

  discardTaskWorktree(taskId: string): TaskRecord {
    return this.worktreeCoordinator.discardTaskWorktree(taskId);
  }

  mergeTaskWorktree(taskId: string): { task: TaskRecord; mergeNote: string } {
    return this.worktreeCoordinator.mergeTaskWorktree(taskId);
  }

  async shutdown(): Promise<void> {
    await this.runner.shutdownAll();
  }
}
