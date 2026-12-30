import type {
  AntigravityLiveSessionPulse,
  DeskId,
  DeskLiveState,
  ModelCatalogInfo,
  NativeCodexSessionItem,
  QuotaUsageSnapshot,
  RuntimeHealthReport,
  ServerWsMessage,
  SharedContextSnapshot,
  StudioSnapshot,
  TaskEventRecord,
  TaskRecord,
  WorkspaceRecord,
} from '@agent-studio/shared';

export interface StudioMessageSlice {
  tabWorkspaceId: string | null;
  activeWorkspace: WorkspaceRecord | null;
  workspaces: readonly WorkspaceRecord[];
  desks: readonly DeskLiveState[];
  runningDesksByWorkspace: Readonly<Record<string, readonly DeskId[]>>;
  tasks: readonly TaskRecord[];
  runtimeHealth: RuntimeHealthReport | null;
  liveAppPulses: readonly AntigravityLiveSessionPulse[];
  modelCatalog: ModelCatalogInfo | null;
  quotaUsage: QuotaUsageSnapshot | null;
  sharedContext: SharedContextSnapshot | null;
  nativeCodexSessions: readonly NativeCodexSessionItem[];
  nativeAgySessions: readonly NativeCodexSessionItem[];
  eventsByTaskId: Record<string, readonly TaskEventRecord[]>;
  bannerMessage: { kind: 'info' | 'error' | 'success'; text: string } | null;
}

export function readInitialTabWorkspaceId(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const param = new URLSearchParams(window.location.search).get('workspace');
  return param && param.trim().length > 0 ? param.trim() : null;
}

export function upsertTaskList(list: readonly TaskRecord[], updated: TaskRecord): TaskRecord[] {
  const exists = list.some((item) => item.id === updated.id);
  if (!exists) {
    return [updated, ...list];
  }
  return list.map((item) => (item.id === updated.id ? updated : item));
}

export function updateRunningDeskMap(
  current: Readonly<Record<string, readonly DeskId[]>>,
  workspaceId: string,
  deskId: DeskId,
  isBusy: boolean,
): Record<string, readonly DeskId[]> {
  const prev = current[workspaceId] ?? [];
  const next = isBusy
    ? prev.includes(deskId)
      ? prev
      : [...prev, deskId]
    : prev.filter((id) => id !== deskId);
  return { ...current, [workspaceId]: next };
}

export function isDeskBusyState(desk: DeskLiveState): boolean {
  return (
    desk.visualState !== 'idle' &&
    desk.visualState !== 'done' &&
    desk.visualState !== 'error' &&
    desk.visualState !== 'interrupted'
  );
}

export function reduceServerMessage(
  state: StudioMessageSlice,
  msg: ServerWsMessage,
): Partial<StudioMessageSlice> {
  if (msg.type === 'snapshot') {
    const snap: StudioSnapshot = msg.payload;
    const viewedId = state.tabWorkspaceId;
    if (
      viewedId &&
      snap.activeWorkspace &&
      snap.activeWorkspace.id !== viewedId &&
      snap.workspaces.some((w) => w.id === viewedId)
    ) {
      return {
        workspaces: snap.workspaces,
        runningDesksByWorkspace: snap.runningDesksByWorkspace ?? state.runningDesksByWorkspace,
        runtimeHealth: snap.runtimeHealth,
        liveAppPulses: snap.liveAppPulses,
        modelCatalog: snap.modelCatalog,
        quotaUsage: snap.quotaUsage ?? state.quotaUsage,
      };
    }
    return {
      tabWorkspaceId: snap.activeWorkspace?.id ?? viewedId,
      activeWorkspace: snap.activeWorkspace,
      workspaces: snap.workspaces,
      desks: snap.desks,
      runningDesksByWorkspace: snap.runningDesksByWorkspace ?? {},
      tasks: snap.tasks,
      runtimeHealth: snap.runtimeHealth,
      liveAppPulses: snap.liveAppPulses,
      modelCatalog: snap.modelCatalog,
      quotaUsage: snap.quotaUsage ?? state.quotaUsage,
      sharedContext: snap.sharedContext,
      nativeCodexSessions: snap.nativeCodexSessions,
      nativeAgySessions: snap.nativeAgySessions ?? [],
    };
  }

  if (msg.type === 'desk.updated') {
    const updatedDesk = msg.payload;
    const currentWsId = state.activeWorkspace?.id ?? '';
    const targetWsId = updatedDesk.workspaceId ?? '';
    return {
      runningDesksByWorkspace: targetWsId
        ? updateRunningDeskMap(
            state.runningDesksByWorkspace,
            targetWsId,
            updatedDesk.definition.id,
            isDeskBusyState(updatedDesk),
          )
        : state.runningDesksByWorkspace,
      ...(targetWsId === '' || targetWsId === currentWsId
        ? {
            desks: state.desks.map((d) =>
              d.definition.id === updatedDesk.definition.id ? updatedDesk : d,
            ),
          }
        : {}),
    };
  }

  if (msg.type === 'task.updated') {
    const task = msg.payload;
    const currentWsId = state.activeWorkspace?.id ?? '';
    return {
      runningDesksByWorkspace: updateRunningDeskMap(
        state.runningDesksByWorkspace,
        task.workspaceId,
        task.deskId,
        task.status === 'running',
      ),
      ...(task.workspaceId === currentWsId ? { tasks: upsertTaskList(state.tasks, task) } : {}),
    };
  }

  if (msg.type === 'task.event') {
    const ev = msg.payload;
    const existing = state.eventsByTaskId[ev.taskId] ?? [];
    const existingIdx = existing.findIndex((item) => item.id === ev.id);
    const nextList =
      existingIdx >= 0
        ? existing.map((item, idx) => (idx === existingIdx ? ev : item))
        : [...existing, ev];
    return {
      eventsByTaskId: { ...state.eventsByTaskId, [ev.taskId]: nextList },
    };
  }

  if (msg.type === 'health.updated') {
    return { runtimeHealth: msg.payload };
  }

  if (msg.type === 'usage.updated') {
    return { quotaUsage: msg.payload };
  }

  if (msg.type === 'app.pulses') {
    return { liveAppPulses: msg.payload };
  }

  if (msg.type === 'context.updated') {
    const activePath = state.activeWorkspace?.path;
    if (!activePath || msg.payload.workspacePath === activePath) {
      return { sharedContext: msg.payload };
    }
    return {};
  }

  if (msg.type === 'zone.conflict') {
    const c = msg.payload;
    if (!state.tasks.some((t) => t.id === c.taskId)) {
      return {};
    }
    return {
      bannerMessage: {
        kind: 'error',
        text: `CẢNH BÁO ĐÈ FILE: Bàn ${c.deskId} vừa chạm vào "${c.filePath}" (đang bị khóa bởi ${c.ownerDeskId})!`,
      },
    };
  }

  return {};
}
