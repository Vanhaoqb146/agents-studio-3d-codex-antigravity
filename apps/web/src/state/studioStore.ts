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
  type QuotaUsageSnapshot,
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
import {
  readInitialTabWorkspaceId,
  reduceServerMessage,
  upsertTaskList,
} from './storeMessageReducer.ts';
import type { StudioThemeMode } from '../theme/visualTokens.ts';

export type StudioViewMode = '3d' | 'split';

export type StudioPreviewModal =
  | { readonly kind: 'image'; readonly filePath: string; readonly caption?: string }
  | { readonly kind: 'document'; readonly filePath: string }
  | null;

interface StudioUiStore {
  connected: boolean;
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
  refreshingQuota: boolean;
  sharedContext: SharedContextSnapshot | null;
  nativeCodexSessions: readonly NativeCodexSessionItem[];
  nativeAgySessions: readonly NativeCodexSessionItem[];

  themeMode: StudioThemeMode;
  viewMode: StudioViewMode;
  chatFocusFull: boolean;
  selectedDeskId: DeskId | null;
  assignModalDeskId: DeskId | null;
  isAssignModalOpen: boolean;
  isWorkspacePickerOpen: boolean;
  isContextDrawerOpen: boolean;
  isLeftSidebarOpen: boolean;
  requestedTaskSelection: {
    readonly deskId: DeskId;
    readonly taskId: string | null;
    readonly nonce: number;
  } | null;
  previewModal: StudioPreviewModal;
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
  toggleChatFocusFull: (open?: boolean) => void;
  selectDesk: (deskId: DeskId | null) => void;
  openAssignModal: (deskId?: DeskId) => void;
  closeAssignModal: () => void;
  openWorkspacePicker: () => void;
  closeWorkspacePicker: () => void;
  toggleContextDrawer: (open?: boolean) => void;
  toggleLeftSidebar: (open?: boolean) => void;
  openDeskTaskSession: (deskId: DeskId, taskId: string | null) => void;
  openImageLightbox: (filePath: string, caption?: string) => void;
  openDocumentPreview: (filePath: string) => void;
  closePreviewModal: () => void;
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
  refreshQuotaUsage: () => Promise<void>;
  updateDeskModel: (deskId: DeskId, payload: UpdateDeskModelPayload) => Promise<void>;
  publishContext: (payload: PublishContextPayload & { fromDeskId?: DeskId }) => Promise<void>;
  unlockDeskZone: (deskId: DeskId) => Promise<void>;
  refreshProjectMap: () => Promise<void>;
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

export const useStudioStore = create<StudioUiStore>((set, get) => ({
  connected: false,
  tabWorkspaceId: readInitialTabWorkspaceId(),
  activeWorkspace: null,
  workspaces: [],
  desks: initialDesks,
  runningDesksByWorkspace: {},
  tasks: [],
  runtimeHealth: null,
  liveAppPulses: [],
  modelCatalog: null,
  quotaUsage: null,
  refreshingQuota: false,
  sharedContext: null,
  nativeCodexSessions: [],
  nativeAgySessions: [],

  themeMode: 'daylight',
  viewMode: '3d',
  chatFocusFull: false,
  selectedDeskId: 'agy-lead',
  assignModalDeskId: null,
  isAssignModalOpen: false,
  isWorkspacePickerOpen: false,
  isContextDrawerOpen: false,
  isLeftSidebarOpen:
    typeof window === 'undefined'
      ? true
      : window.localStorage.getItem('agent-studio:left-sidebar') !== 'false',
  requestedTaskSelection: null,
  previewModal: null,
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
      .fetchSnapshot(get().tabWorkspaceId ?? undefined)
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
    set((state) => reduceServerMessage(state, msg));
  },

  toggleThemeMode: () =>
    set((s) => ({ themeMode: s.themeMode === 'daylight' ? 'midnight' : 'daylight' })),

  setViewMode: (mode) => set({ viewMode: mode }),

  toggleChatFocusFull: (open) =>
    set((s) => ({ chatFocusFull: open ?? !s.chatFocusFull })),

  selectDesk: (deskId) => {
    set((s) => ({
      selectedDeskId: deskId,
      ...(deskId === null && s.chatFocusFull ? { chatFocusFull: false } : {}),
    }));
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
  toggleLeftSidebar: (open) =>
    set((s) => {
      const next = open ?? !s.isLeftSidebarOpen;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('agent-studio:left-sidebar', next ? 'true' : 'false');
      }
      return { isLeftSidebarOpen: next };
    }),
  openDeskTaskSession: (deskId, taskId) => {
    set((s) => ({
      selectedDeskId: deskId,
      requestedTaskSelection: {
        deskId,
        taskId,
        nonce: (s.requestedTaskSelection?.nonce ?? 0) + 1,
      },
    }));
    if (taskId) {
      void get().loadTaskEvents(taskId);
    }
  },
  openImageLightbox: (filePath, caption) =>
    set({ previewModal: { kind: 'image', filePath, caption } }),
  openDocumentPreview: (filePath) =>
    set({ previewModal: { kind: 'document', filePath } }),
  closePreviewModal: () => set({ previewModal: null }),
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
        await get().selectWorkspace(res.workspace.id);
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
    await get().selectWorkspace(workspace.id);
    set({ bannerMessage: { kind: 'success', text: `Đã mở không gian dự án: ${workspace.name}` } });
  },

  selectWorkspace: async (id) => {
    set({ tabWorkspaceId: id });
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('workspace', id);
      window.history.replaceState({}, '', url.toString());
    }
    const snap = await studioApi.fetchSnapshot(id);
    get().applyServerMessage({ type: 'snapshot', payload: snap });
  },

  refreshHealth: async () => {
    const { runtimeHealth } = await studioApi.refreshHealth();
    const snap = await studioApi.fetchSnapshot(get().tabWorkspaceId ?? undefined);
    get().applyServerMessage({ type: 'snapshot', payload: snap });
    set({
      runtimeHealth,
      bannerMessage: { kind: 'info', text: 'Đã làm mới trạng thái CLI, Quota & danh sách Model.' },
    });
  },

  refreshQuotaUsage: async () => {
    set({ refreshingQuota: true });
    try {
      const { quotaUsage } = await studioApi.refreshQuotaUsage();
      set({ quotaUsage });
    } catch (err) {
      set({
        bannerMessage: {
          kind: 'error',
          text: err instanceof Error ? err.message : 'Không thể làm mới thông số quota',
        },
      });
    } finally {
      set({ refreshingQuota: false });
    }
  },

  updateDeskModel: async (deskId, payload) => {
    const { desk } = await studioApi.updateDeskModel(deskId, payload, get().activeWorkspace?.id);
    set((state) => ({
      desks: state.desks.map((d) => (d.definition.id === deskId ? desk : d)),
      bannerMessage: {
        kind: 'success',
        text: `Đã lưu cấu hình ${desk.modelConfig.model ?? 'mặc định'} (${desk.modelConfig.effort}) cho ${desk.definition.title}.`,
      },
    }));
  },

  publishContext: async (payload) => {
    const { sharedContext } = await studioApi.publishContext({
      ...payload,
      workspacePath: payload.workspacePath ?? get().activeWorkspace?.path,
    });
    set({
      sharedContext,
      bannerMessage: { kind: 'success', text: 'Đã cập nhật Bộ nhớ Ngữ cảnh Chung cho cả đội.' },
    });
  },

  unlockDeskZone: async (deskId) => {
    const { sharedContext } = await studioApi.unlockDeskZone(deskId, get().activeWorkspace?.id);
    set({
      sharedContext,
      bannerMessage: { kind: 'info', text: `Đã mở khóa vùng file của bàn ${deskId}.` },
    });
  },

  refreshProjectMap: async () => {
    const { sharedContext } = await studioApi.refreshProjectMap(get().activeWorkspace?.id);
    set({
      sharedContext,
      bannerMessage: { kind: 'info', text: 'Đã quét lại Bản đồ Dự án mới nhất.' },
    });
  },

  refreshNativeCodexSessions: async () => {
    const { sessions } = await studioApi.fetchNativeCodexSessions(get().activeWorkspace?.id);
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
    await studioApi.resetDesk(deskId, get().activeWorkspace?.id);
  },
}));
