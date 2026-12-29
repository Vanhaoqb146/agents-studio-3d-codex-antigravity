import { create } from 'zustand';
import {
  DEFAULT_DESK_DEFINITIONS,
  type AntigravityLiveSessionPulse,
  type CreateTaskPayload,
  type DeskId,
  type DeskLiveState,
  type EngineId,
  type ModelCatalogInfo,
  type NativeCodexSessionItem,
  type PastedImageAttachment,
  type PublishContextPayload,
  type ReasoningEffort,
  type RuntimeHealthReport,
  type ServerWsMessage,
  type SharedContextSnapshot,
  type StudioSnapshot,
  type TaskEventRecord,
  type TaskRecord,
  type UpdateDeskModelPayload,
  type WorkspaceRecord,
} from '@agent-studio/shared';
import { studioApi } from './apiClient.ts';
import type { StudioThemeMode } from '../theme/visualTokens.ts';

export type StudioViewMode = '3d' | 'split';

interface StudioUiStore {
  connected: boolean;
  activeWorkspace: WorkspaceRecord | null;
  workspaces: readonly WorkspaceRecord[];
  desks: readonly DeskLiveState[];
  tasks: readonly TaskRecord[];
  runtimeHealth: RuntimeHealthReport | null;
  liveAppPulses: readonly AntigravityLiveSessionPulse[];
  modelCatalog: ModelCatalogInfo | null;
  sharedContext: SharedContextSnapshot | null;
  nativeCodexSessions: readonly NativeCodexSessionItem[];
  nativeAgySessions: readonly NativeCodexSessionItem[];

  themeMode: StudioThemeMode;
  viewMode: StudioViewMode;
  selectedDeskId: DeskId | null;
  assignModalDeskId: DeskId | null;
  isAssignModalOpen: boolean;
  isWorkspacePickerOpen: boolean;
  isContextDrawerOpen: boolean;
  pickingNativeFolder: boolean;
  gpuSaverMode: boolean;
  cameraResetTick: number;
  bannerMessage: { kind: 'info' | 'error' | 'success'; text: string } | null;

  eventsByTaskId: Record<string, readonly TaskEventRecord[]>;
  nativeEventsByThreadId: Record<string, readonly TaskEventRecord[]>;
  loadingNativeThreadId: string | null;
  diffByTaskId: Record<string, string>;

  initializeRealtime: () => () => void;
  applyServerMessage: (msg: ServerWsMessage) => void;
  toggleThemeMode: () => void;
  setViewMode: (mode: StudioViewMode) => void;
  selectDesk: (deskId: DeskId | null) => void;
  openAssignModal: (deskId?: DeskId) => void;
  closeAssignModal: () => void;
  openWorkspacePicker: () => void;
  closeWorkspacePicker: () => void;
  toggleContextDrawer: (open?: boolean) => void;
  toggleGpuSaver: () => void;
  resetCamera: () => void;
  setBanner: (banner: { kind: 'info' | 'error' | 'success'; text: string } | null) => void;

  loadTaskEvents: (taskId: string) => Promise<void>;
  loadNativeSessionEvents: (
    engine: EngineId,
    threadId: string,
  ) => Promise<{ linkedTaskId: string | null; events: TaskEventRecord[] }>;
  loadTaskDiff: (taskId: string) => Promise<void>;
  pickNativeFolder: () => Promise<void>;
  openExternal: (target: 'explorer' | 'vscode', folderPath?: string) => Promise<void>;
  openLocalFile: (filePath: string, action: 'open' | 'reveal' | 'vscode') => Promise<void>;
  registerWorkspace: (path: string) => Promise<void>;
  selectWorkspace: (id: string) => Promise<void>;
  refreshHealth: () => Promise<void>;
  updateDeskModel: (deskId: DeskId, payload: UpdateDeskModelPayload) => Promise<void>;
  publishContext: (payload: PublishContextPayload & { fromDeskId?: DeskId }) => Promise<void>;
  unlockDeskZone: (deskId: DeskId) => Promise<void>;
  refreshNativeCodexSessions: () => Promise<void>;
  dispatchTask: (payload: CreateTaskPayload) => Promise<TaskRecord>;
  interruptTask: (taskId: string, force?: boolean) => Promise<void>;
  steerTask: (
    taskId: string,
    instruction: string,
    opts?: {
      model?: string | null;
      effort?: ReasoningEffort;
      imageBase64List?: readonly PastedImageAttachment[];
      fullApproval?: boolean;
      autoOrchestrate?: boolean;
    },
  ) => Promise<void>;
  sendToCrossReview: (taskId: string) => Promise<void>;
  discardWorktree: (taskId: string) => Promise<void>;
  mergeWorktree: (taskId: string) => Promise<void>;
  resetDesk: (deskId: DeskId) => Promise<void>;
}

const initialDesks: DeskLiveState[] = DEFAULT_DESK_DEFINITIONS.map((definition) => ({
  definition,
  visualState: 'idle',
  activeTaskId: null,
  headline: definition.id === 'agy-lead' ? 'Đồng bộ Antigravity App' : 'Sẵn sàng nhận lệnh',
  detail: definition.specialtySummary,
  modelConfig: { model: null, effort: 'high' },
  lockedPaths: [],
  updatedAt: new Date().toISOString(),
}));

function upsertTaskList(list: readonly TaskRecord[], updated: TaskRecord): TaskRecord[] {
  const exists = list.some((item) => item.id === updated.id);
  if (!exists) {
    return [updated, ...list];
  }
  return list.map((item) => (item.id === updated.id ? updated : item));
}

export const useStudioStore = create<StudioUiStore>((set, get) => ({
  connected: false,
  activeWorkspace: null,
  workspaces: [],
  desks: initialDesks,
  tasks: [],
  runtimeHealth: null,
  liveAppPulses: [],
  modelCatalog: null,
  sharedContext: null,
  nativeCodexSessions: [],
  nativeAgySessions: [],

  themeMode: 'daylight',
  viewMode: '3d',
  selectedDeskId: null,
  assignModalDeskId: null,
  isAssignModalOpen: false,
  isWorkspacePickerOpen: false,
  isContextDrawerOpen: false,
  pickingNativeFolder: false,
  gpuSaverMode: false,
  cameraResetTick: 0,
  bannerMessage: null,

  eventsByTaskId: {},
  nativeEventsByThreadId: {},
  loadingNativeThreadId: null,
  diffByTaskId: {},

  initializeRealtime: () => {
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    void studioApi
      .fetchSnapshot()
      .then((snap) => get().applyServerMessage({ type: 'snapshot', payload: snap }))
      .catch(() => {
        // Reconnect loop handles retry
      });

    const connect = () => {
      if (disposed) {
        return;
      }
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      socket.onopen = () => set({ connected: true });
      socket.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as ServerWsMessage;
          get().applyServerMessage(parsed);
        } catch {
          // Ignore malformed packet
        }
      };
      socket.onclose = () => {
        set({ connected: false });
        if (!disposed) {
          reconnectTimer = setTimeout(connect, 1800);
        }
      };
    };

    connect();
    return () => {
      disposed = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
      }
      socket?.close();
    };
  },

  applyServerMessage: (msg: ServerWsMessage) => {
    if (msg.type === 'snapshot') {
      const snap: StudioSnapshot = msg.payload;
      set({
        activeWorkspace: snap.activeWorkspace,
        workspaces: snap.workspaces,
        desks: snap.desks,
        tasks: snap.tasks,
        runtimeHealth: snap.runtimeHealth,
        liveAppPulses: snap.liveAppPulses,
        modelCatalog: snap.modelCatalog,
        sharedContext: snap.sharedContext,
        nativeCodexSessions: snap.nativeCodexSessions,
        nativeAgySessions: snap.nativeAgySessions ?? [],
      });
      return;
    }

    if (msg.type === 'desk.updated') {
      set((state) => ({
        desks: state.desks.map((d) =>
          d.definition.id === msg.payload.definition.id ? msg.payload : d,
        ),
      }));
      return;
    }

    if (msg.type === 'task.updated') {
      set((state) => ({ tasks: upsertTaskList(state.tasks, msg.payload) }));
      return;
    }

    if (msg.type === 'task.event') {
      const ev = msg.payload;
      set((state) => {
        const existing = state.eventsByTaskId[ev.taskId] ?? [];
        const existingIdx = existing.findIndex((item) => item.id === ev.id);
        const nextList =
          existingIdx >= 0
            ? existing.map((item, idx) => (idx === existingIdx ? ev : item))
            : [...existing, ev];
        return {
          eventsByTaskId: { ...state.eventsByTaskId, [ev.taskId]: nextList },
        };
      });
      return;
    }

    if (msg.type === 'health.updated') {
      set({ runtimeHealth: msg.payload });
      return;
    }

    if (msg.type === 'app.pulses') {
      set({ liveAppPulses: msg.payload });
      return;
    }

    if (msg.type === 'context.updated') {
      set({ sharedContext: msg.payload });
      return;
    }

    if (msg.type === 'zone.conflict') {
      const c = msg.payload;
      set({
        bannerMessage: {
          kind: 'error',
          text: `CẢNH BÁO ĐÈ FILE: Bàn ${c.deskId} vừa chạm vào "${c.filePath}" (đang bị khóa bởi ${c.ownerDeskId})!`,
        },
      });
    }
  },

  toggleThemeMode: () =>
    set((s) => ({ themeMode: s.themeMode === 'daylight' ? 'midnight' : 'daylight' })),

  setViewMode: (mode) => set({ viewMode: mode }),

  selectDesk: (deskId) => {
    set({ selectedDeskId: deskId });
    if (!deskId) {
      return;
    }
    const desk = get().desks.find((d) => d.definition.id === deskId);
    if (desk?.activeTaskId) {
      void get().loadTaskEvents(desk.activeTaskId);
    }
  },

  openAssignModal: (deskId) =>
    set({
      isAssignModalOpen: true,
      assignModalDeskId: deskId ?? get().selectedDeskId ?? 'agy-lead',
    }),

  closeAssignModal: () => set({ isAssignModalOpen: false }),
  openWorkspacePicker: () => set({ isWorkspacePickerOpen: true }),
  closeWorkspacePicker: () => set({ isWorkspacePickerOpen: false }),
  toggleContextDrawer: (open) =>
    set((s) => ({ isContextDrawerOpen: open ?? !s.isContextDrawerOpen })),
  toggleGpuSaver: () => set((s) => ({ gpuSaverMode: !s.gpuSaverMode })),
  resetCamera: () => set((s) => ({ cameraResetTick: s.cameraResetTick + 1, selectedDeskId: null })),
  setBanner: (banner) => set({ bannerMessage: banner }),

  loadTaskEvents: async (taskId) => {
    const { events } = await studioApi.fetchTaskEvents(taskId);
    set((state) => ({ eventsByTaskId: { ...state.eventsByTaskId, [taskId]: events } }));
  },

  loadNativeSessionEvents: async (engine, threadId) => {
    set({ loadingNativeThreadId: threadId });
    try {
      const res = await studioApi.fetchNativeSessionEvents(engine, threadId);
      set((state) => ({
        nativeEventsByThreadId: {
          ...state.nativeEventsByThreadId,
          [threadId]: res.events,
        },
        ...(res.linkedTaskId
          ? { eventsByTaskId: { ...state.eventsByTaskId, [res.linkedTaskId]: res.events } }
          : {}),
      }));
      return { linkedTaskId: res.linkedTaskId, events: res.events };
    } finally {
      set((state) =>
        state.loadingNativeThreadId === threadId ? { loadingNativeThreadId: null } : state,
      );
    }
  },

  loadTaskDiff: async (taskId) => {
    const { task, diff } = await studioApi.fetchTaskDiff(taskId);
    set((state) => ({
      tasks: upsertTaskList(state.tasks, task),
      diffByTaskId: { ...state.diffByTaskId, [taskId]: diff },
    }));
  },

  pickNativeFolder: async () => {
    set({ pickingNativeFolder: true });
    try {
      const res = await studioApi.pickNativeFolder();
      if (!res.cancelled && res.workspace) {
        set({
          bannerMessage: { kind: 'success', text: `Đã mở không gian dự án: ${res.workspace.name}` },
        });
      }
    } catch (err) {
      set({
        bannerMessage: {
          kind: 'error',
          text: err instanceof Error ? err.message : 'Không thể mở hộp thoại chọn thư mục Windows',
        },
      });
    } finally {
      set({ pickingNativeFolder: false });
    }
  },

  openExternal: async (target, folderPath) => {
    await studioApi.openExternal(target, folderPath);
    set({
      bannerMessage: {
        kind: 'info',
        text: target === 'vscode' ? 'Đang mở dự án trong VS Code…' : 'Đang mở thư mục trong Windows Explorer…',
      },
    });
  },

  openLocalFile: async (filePath, action) => {
    try {
      await studioApi.triggerFileAction(filePath, action);
    } catch (err) {
      set({
        bannerMessage: {
          kind: 'error',
          text: err instanceof Error ? err.message : 'Không thể mở file được chọn',
        },
      });
    }
  },

  registerWorkspace: async (folderPath) => {
    const { workspace } = await studioApi.registerWorkspace(folderPath);
    set({ bannerMessage: { kind: 'success', text: `Đã mở không gian dự án: ${workspace.name}` } });
  },

  selectWorkspace: async (id) => {
    await studioApi.selectWorkspace(id);
  },

  refreshHealth: async () => {
    const { runtimeHealth } = await studioApi.refreshHealth();
    set({
      runtimeHealth,
      bannerMessage: { kind: 'info', text: 'Đã làm mới trạng thái Codex & danh sách Model.' },
    });
  },

  updateDeskModel: async (deskId, payload) => {
    const { desk } = await studioApi.updateDeskModel(deskId, payload);
    set((state) => ({
      desks: state.desks.map((d) => (d.definition.id === deskId ? desk : d)),
      bannerMessage: {
        kind: 'success',
        text: `Đã lưu cấu hình ${desk.modelConfig.model ?? 'mặc định'} (${desk.modelConfig.effort}) cho ${desk.definition.title}.`,
      },
    }));
  },

  publishContext: async (payload) => {
    const { sharedContext } = await studioApi.publishContext(payload);
    set({
      sharedContext,
      bannerMessage: { kind: 'success', text: 'Đã cập nhật Bộ nhớ Ngữ cảnh Chung cho cả đội.' },
    });
  },

  unlockDeskZone: async (deskId) => {
    const { sharedContext } = await studioApi.unlockDeskZone(deskId);
    set({
      sharedContext,
      bannerMessage: { kind: 'info', text: `Đã mở khóa vùng file của bàn ${deskId}.` },
    });
  },

  refreshNativeCodexSessions: async () => {
    const { sessions } = await studioApi.fetchNativeCodexSessions();
    set({ nativeCodexSessions: sessions });
  },

  dispatchTask: async (payload) => {
    const { task } = await studioApi.createTask(payload);
    set((state) => ({
      tasks: upsertTaskList(state.tasks, task),
      isAssignModalOpen: false,
      selectedDeskId: task.deskId,
      bannerMessage: { kind: 'info', text: `Đã giao "${task.title}" cho bàn ${task.deskId}.` },
    }));
    void get().loadTaskEvents(task.id);
    return task;
  },

  interruptTask: async (taskId, force = false) => {
    const { task } = await studioApi.interruptTask(taskId, force);
    set((state) => ({
      tasks: upsertTaskList(state.tasks, task),
      bannerMessage: {
        kind: 'info',
        text: 'Đã ngắt tiến trình ngay lập tức. Anh có thể Nắn hướng hoặc Hủy nhánh.',
      },
    }));
  },

  steerTask: async (taskId, instruction, opts) => {
    const { task } = await studioApi.steerTask(taskId, {
      instruction,
      ...opts,
    });
    set((state) => ({
      tasks: upsertTaskList(state.tasks, task),
      bannerMessage: { kind: 'info', text: 'Đã gửi chỉ đạo nắn hướng và chạy tiếp phiên.' },
    }));
  },

  sendToCrossReview: async (taskId) => {
    const { task } = await studioApi.crossReviewTask(taskId, { reviewerDeskId: 'codex-qa' });
    set((state) => ({
      tasks: upsertTaskList(state.tasks, task),
      selectedDeskId: task.deskId,
      bannerMessage: {
        kind: 'success',
        text: 'Đã chuyển hồ sơ & diff sang Bàn Codex QA soi khớp nối.',
      },
    }));
    void get().loadTaskEvents(task.id);
  },

  discardWorktree: async (taskId) => {
    const { task } = await studioApi.discardWorktree(taskId);
    set((state) => ({
      tasks: upsertTaskList(state.tasks, task),
      bannerMessage: { kind: 'info', text: 'Đã hủy và dọn sạch nhánh Git Worktree tạm.' },
    }));
  },

  mergeWorktree: async (taskId) => {
    const { task, mergeNote } = await studioApi.mergeWorktree(taskId);
    set((state) => ({
      tasks: upsertTaskList(state.tasks, task),
      bannerMessage: { kind: 'success', text: mergeNote },
    }));
  },

  resetDesk: async (deskId) => {
    await studioApi.resetDesk(deskId);
  },
}));
