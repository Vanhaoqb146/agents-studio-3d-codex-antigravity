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
  QuotaUsageSnapshot,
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
import { CodexRuntimeAdapter } from '../adapters/codexAdapter.ts';
import { inspectRuntimeHealth, type AgentRuntimeAdapter } from '../adapters/runtimeAdapter.ts';
import {
  discoverLiveAgyModelsAsync,
  readLocalModelCatalog,
} from '../codex/modelCatalogService.ts';
import { SharedContextService } from '../context/sharedContextService.ts';
import { DeskRegistry } from '../domain/deskRegistry.ts';
import { GitWorkspaceService } from '../git/gitWorkspaceService.ts';
import type { StudioRepository } from '../persistence/studioRepository.ts';
import {
  createInitialQuotaUsageSnapshot,
  readFullQuotaUsageSnapshot,
} from '../usage/quotaUsageService.ts';
import { AutoWakeCoordinator } from './autoWakeCoordinator.ts';
import { TaskExecutionRunner } from './taskRunner.ts';
import { WorkspaceSessionService } from './workspaceSessionService.ts';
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
  private readonly workspaceSessions: WorkspaceSessionService;
  private readonly autoWake = new AutoWakeCoordinator();
  private readonly listeners = new Set<(msg: ServerWsMessage) => void>();

  private runtimeHealth: RuntimeHealthReport;
  private modelCatalog: ModelCatalogInfo;
  private quotaUsage: QuotaUsageSnapshot;
  private liveAppPulses: AntigravityLiveSessionPulse[] = [];
  private disposed = false;

  constructor(params: {
    repo: StudioRepository;
    gitService?: GitWorkspaceService;
    sharedContext?: SharedContextService;
    adapters?: Partial<Record<EngineId, AgentRuntimeAdapter>>;
    defaultWorkspacePath?: string;
    skipLiveQuotaProbe?: boolean;
  }) {
    this.repo = params.repo;
    this.gitService = params.gitService ?? new GitWorkspaceService();
    this.sharedContext = params.sharedContext ?? new SharedContextService();
    // Skip synchronous `agy models` (10s timeout) during boot so Fastify binds port 4747 immediately;
    // live models are probed asynchronously right below without delaying startup.
    this.modelCatalog = readLocalModelCatalog(undefined, {
      skipLiveAgyProbe: true,
    });
    this.quotaUsage = createInitialQuotaUsageSnapshot();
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
      onTaskSettled: (settled) => {
        this.autoWake.handleTaskSettled(settled, {
          repo: this.repo,
          runner: this.runner,
          steerTask: (id, payload) => this.steerTask(id, payload),
        });
        if (!params.skipLiveQuotaProbe && !this.disposed) {
          void this.refreshQuotaUsage();
        }
      },
    });
    this.worktreeCoordinator = new WorktreeReviewCoordinator({
      repo: this.repo,
      gitService: this.gitService,
      desks: this.desks,
      runner: this.runner,
      emit: (msg) => this.emit(msg),
    });
    this.workspaceSessions = new WorkspaceSessionService({
      repo: this.repo,
      gitService: this.gitService,
      sharedContext: this.sharedContext,
      desks: this.desks,
      defaultWorkspacePath: params.defaultWorkspacePath,
    });

    this.runtimeHealth = inspectRuntimeHealth();
    this.liveAppPulses = readRecentAntigravityAppPulses();
    if (!params.skipLiveQuotaProbe) {
      void this.refreshQuotaUsage();
      void this.refreshAgyModelsAsync();
    }
  }

  private async refreshAgyModelsAsync(): Promise<void> {
    const liveAgyModels = await discoverLiveAgyModelsAsync();
    if (this.disposed) {
      return;
    }
    this.modelCatalog = {
      ...this.modelCatalog,
      agyModels: liveAgyModels,
    };
    this.emit({ type: 'snapshot', payload: this.getSnapshot() });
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

  private resolveTargetWorkspace(workspaceId?: string): WorkspaceRecord | null {
    return this.workspaceSessions.resolveTargetWorkspace(workspaceId);
  }

  private resolveWorkspaceByPathOrId(opts: {
    workspaceId?: string;
    workspacePath?: string;
    activate?: boolean;
  }): WorkspaceRecord | null {
    return this.workspaceSessions.resolveWorkspaceByPathOrId(opts);
  }

  private syncActiveWorkspaceContext(workspaceId?: string): SharedContextSnapshot | null {
    return this.workspaceSessions.syncWorkspaceContext(this.resolveTargetWorkspace(workspaceId));
  }

  getAllowedWorkspaceRoots(): string[] {
    return this.workspaceSessions.getAllowedWorkspaceRoots();
  }

  getReferencedTaskTexts(): string[] {
    return this.workspaceSessions.getReferencedTaskTexts();
  }

  getSnapshot(workspaceId?: string): StudioSnapshot {
    const workspaces = this.repo.listWorkspaces();
    const targetWorkspace = this.resolveTargetWorkspace(workspaceId);
    const sharedContext = this.syncActiveWorkspaceContext(targetWorkspace?.id);

    return {
      activeWorkspace: targetWorkspace,
      workspaces,
      desks: this.desks.listStates(targetWorkspace?.id ?? ''),
      runningDesksByWorkspace: this.runner.listRunningDesksByWorkspace(),
      tasks: this.repo.listTasks(targetWorkspace?.id, 35),
      runtimeHealth: this.runtimeHealth,
      liveAppPulses: this.liveAppPulses,
      modelCatalog: this.modelCatalog,
      quotaUsage: this.quotaUsage,
      sharedContext,
      nativeCodexSessions: this.workspaceSessions.getNativeCodexSessions(targetWorkspace?.path),
      nativeAgySessions: this.workspaceSessions.getNativeAgySessions(targetWorkspace?.path),
    };
  }

  getNativeCodexSessions(workspaceId?: string): NativeCodexSessionItem[] {
    return this.workspaceSessions.getNativeCodexSessions(this.resolveTargetWorkspace(workspaceId)?.path);
  }

  getNativeAgySessions(workspaceId?: string): NativeCodexSessionItem[] {
    return this.workspaceSessions.getNativeAgySessions(this.resolveTargetWorkspace(workspaceId)?.path);
  }

  getNativeSessionEvents(
    engine: EngineId,
    threadId: string,
  ): { threadId: string; linkedTaskId: string | null; events: TaskEventRecord[] } {
    return this.workspaceSessions.getNativeSessionEvents(engine, threadId);
  }

  getSharedContext(workspaceId?: string): SharedContextSnapshot | null {
    return this.syncActiveWorkspaceContext(workspaceId);
  }

  publishContext(
    payload: PublishContextPayload,
    fromDeskId: DeskId = 'agy-lead',
  ): SharedContextSnapshot {
    const targetWorkspace = this.resolveWorkspaceByPathOrId({
      workspaceId: payload.workspaceId,
      workspacePath: payload.workspacePath,
      activate: false,
    });
    if (!targetWorkspace) {
      throw new Error('Chưa có dự án nào đang mở để ghi Ngữ cảnh Chung.');
    }

    const updated = this.sharedContext.publishUpdate(targetWorkspace.path, fromDeskId, payload);
    this.desks.syncLockedZones(updated.lockedZones, targetWorkspace.id);
    this.emit({ type: 'context.updated', payload: updated });

    if (fromDeskId === 'agy-lead') {
      const currentDesk = this.desks.getState('agy-lead', targetWorkspace.id);
      if (!currentDesk.activeTaskId) {
        this.desks.transition(
          'agy-lead',
          {
            visualState: payload.visualState ?? 'editing',
            activeTaskId: null,
            headline: payload.headline?.trim() || 'Đang đồng bộ từ Antigravity App',
            detail: payload.summary.slice(0, 180),
          },
          targetWorkspace.id,
        );
      }
    }
    return updated;
  }

  refreshProjectMap(workspaceId?: string): SharedContextSnapshot {
    const target = this.resolveTargetWorkspace(workspaceId);
    if (!target) {
      throw new Error('Chưa có dự án đang mở.');
    }
    const updated = this.sharedContext.refreshProjectMap(target.path);
    this.emit({ type: 'context.updated', payload: updated });
    return updated;
  }

  unlockDeskZone(deskId: DeskId, workspaceId?: string): SharedContextSnapshot {
    const target = this.resolveTargetWorkspace(workspaceId);
    if (!target) {
      throw new Error('Chưa có dự án đang mở.');
    }
    const updated = this.sharedContext.unlockDeskZone(target.path, deskId);
    this.desks.syncLockedZones(updated.lockedZones, target.id);
    this.emit({ type: 'context.updated', payload: updated });
    return updated;
  }

  updateDeskModel(
    deskId: DeskId,
    payload: UpdateDeskModelPayload,
    workspaceId?: string,
  ): DeskLiveState {
    this.repo.upsertDeskSetting(deskId, { model: payload.model, effort: payload.effort });
    const target = this.resolveTargetWorkspace(workspaceId);
    return this.desks.setModelConfig(
      deskId,
      { model: payload.model, effort: payload.effort },
      target?.id ?? '',
    );
  }

  getQuotaUsage(): QuotaUsageSnapshot {
    return this.quotaUsage;
  }

  async refreshQuotaUsage(): Promise<QuotaUsageSnapshot> {
    const latest = await readFullQuotaUsageSnapshot();
    if (!this.disposed) {
      this.quotaUsage = latest;
      this.emit({ type: 'usage.updated', payload: latest });
    }
    return latest;
  }

  refreshHealthAndPulses(): RuntimeHealthReport {
    this.runtimeHealth = inspectRuntimeHealth();
    this.modelCatalog = readLocalModelCatalog();
    this.liveAppPulses = readRecentAntigravityAppPulses();
    void this.refreshQuotaUsage();
    this.emit({ type: 'snapshot', payload: this.getSnapshot() });
    return this.runtimeHealth;
  }

  refreshPulsesOnly(): void {
    this.liveAppPulses = readRecentAntigravityAppPulses();
    this.emit({ type: 'app.pulses', payload: this.liveAppPulses });
  }

  registerWorkspace(
    folderPath: string,
    options?: { activate?: boolean },
  ): WorkspaceRecord {
    const { workspace, activated } = this.workspaceSessions.registerWorkspace(folderPath, options);
    if (activated) {
      this.emit({ type: 'snapshot', payload: this.getSnapshot(workspace.id) });
    }
    return workspace;
  }

  selectWorkspace(workspaceId: string): WorkspaceRecord {
    const updated = this.workspaceSessions.selectWorkspace(workspaceId);
    this.emit({ type: 'snapshot', payload: this.getSnapshot(updated.id) });
    return updated;
  }

  listTaskEvents(taskId: string): TaskEventRecord[] {
    return this.repo.listTaskEvents(taskId);
  }

  resetDeskIfIdle(deskId: DeskId, workspaceId?: string): DeskLiveState {
    const target = this.resolveTargetWorkspace(workspaceId);
    const wsId = target?.id ?? '';
    if (this.runner.isDeskBusy(deskId, wsId)) {
      throw new Error('Bàn này đang chạy tác vụ ở dự án hiện tại, hãy bấm NGẮT trước khi làm mới bàn.');
    }
    return this.desks.resetToIdle(deskId, wsId);
  }

  createAndStartTask(payload: CreateTaskPayload, sourceTaskId: string | null = null): TaskRecord {
    const workspace = this.resolveWorkspaceByPathOrId({
      workspaceId: payload.workspaceId,
      workspacePath: payload.workspacePath,
      activate: false,
    });
    if (!workspace) {
      throw new Error('Vui lòng chọn một thư mục Dự án hợp lệ trước khi giao việc.');
    }
    const deskState = this.desks.getState(payload.deskId, workspace.id);
    const deskDef = deskState.definition;
    if (this.runner.isDeskBusy(deskDef.id, workspace.id)) {
      throw new Error(
        `Bàn "${deskDef.title}" tại dự án "${workspace.name}" đang thực thi một task khác. Anh hãy chờ xong hoặc bấm NGẮT NGAY để chuyển việc.`,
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
      this.desks.syncLockedZones(updatedCtx.lockedZones, workspace.id);
      this.emit({ type: 'context.updated', payload: updatedCtx });
    }

    const shouldInjectContext = payload.injectSharedContext ?? true;
    const contextCapsule = shouldInjectContext
      ? this.sharedContext.buildCapsuleForTurn(
          workspace.path,
          deskDef.id,
          payload.resumeThreadId ?? null,
        )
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
    if (payload.notifyWhenDone && deskDef.engine === 'codex') {
      this.autoWake.armForWorkspace(task.id, workspace.id, this.repo);
    }
    return task;
  }

  waitForTaskSettled(
    taskId: string,
    timeoutMs = 150_000,
    armAutoWakeOnTimeout = false,
  ): Promise<{ timedOut: boolean; task: TaskRecord }> {
    return this.worktreeCoordinator
      .waitForTaskSettled(taskId, timeoutMs, (fn) => this.subscribe(fn))
      .then((res) => {
        if (res.timedOut && armAutoWakeOnTimeout && res.task.engine === 'codex') {
          this.autoWake.armForWorkspace(res.task.id, res.task.workspaceId, this.repo);
        }
        return res;
      });
  }

  async interruptTask(taskId: string, forceImmediate = false): Promise<TaskRecord> {
    const task = this.repo.getTaskById(taskId);
    if (!task) {
      throw new Error('Không tìm thấy task cần ngắt.');
    }
    await this.runner.interrupt(task, forceImmediate);
    return this.repo.getTaskById(taskId) ?? task;
  }

  async interruptDesk(
    deskId: DeskId,
    forceImmediate = false,
    workspaceId?: string,
  ): Promise<TaskRecord | null> {
    const target = this.resolveTargetWorkspace(workspaceId);
    const runningTaskId = this.runner.getRunningTaskIdForDesk(deskId, target?.id);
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
    if (this.runner.isDeskBusy(existing.deskId, existing.workspaceId)) {
      throw new Error('Bàn này đang bận chạy một task khác ở dự án này.');
    }
    const deskState = this.desks.getState(existing.deskId, existing.workspaceId);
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

    const steerCapsule = existing.sessionThreadId
      ? this.sharedContext.buildCapsuleForTurn(
          existing.workspacePath,
          deskDef.id,
          existing.sessionThreadId,
          { isSteer: true },
        )
      : null;

    this.runner.launchTurn({
      initialTask: updatedTask,
      deskDef,
      turnPrompt: steerPrompt,
      contextCapsule: steerCapsule,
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
    this.disposed = true;
    this.autoWake.dispose();
    await this.runner.shutdownAll();
  }
}
