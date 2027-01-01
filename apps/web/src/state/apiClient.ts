import type {
  CreateTaskPayload,
  CrossReviewPayload,
  DeskId,
  DeskLiveState,
  DirectoryBrowseResult,
  EngineId,
  NativeCodexSessionItem,
  PublishContextPayload,
  QuotaUsageSnapshot,
  RuntimeHealthReport,
  SharedContextSnapshot,
  SteerTaskPayload,
  StudioSnapshot,
  TaskEventRecord,
  TaskRecord,
  UpdateDeskModelPayload,
  WorkspaceRecord,
} from '@agent-studio/shared';

export interface LocalTextPreviewResult {
  readonly filePath: string;
  readonly fileName: string;
  readonly ext: string;
  readonly isMarkdown: boolean;
  readonly sizeBytes: number;
  readonly truncated: boolean;
  readonly content: string;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const hasBody = init?.body !== undefined;
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
        ...init?.headers,
      },
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : '';
    if (/failed to fetch|networkerror|load failed/i.test(rawMsg)) {
      throw new Error(
        'Không kết nối được tới Studio Server (127.0.0.1:4747) hoặc gói ảnh đính kèm vượt giới hạn phiên server cũ — hãy kiểm tra/mở lại start-studio.cmd.',
      );
    }
    throw err;
  }
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error ?? `Yêu cầu thất bại (HTTP ${response.status})`);
  }
  return data;
}

export const studioApi = {
  fetchSnapshot: (workspaceId?: string) => {
    const query = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : '';
    return requestJson<StudioSnapshot>(`/api/snapshot${query}`);
  },

  fetchQuotaUsage: () => requestJson<{ quotaUsage: QuotaUsageSnapshot }>('/api/usage'),

  refreshQuotaUsage: () =>
    requestJson<{ quotaUsage: QuotaUsageSnapshot }>('/api/usage/refresh', {
      method: 'POST',
    }),

  browseDirectories: (targetPath?: string) => {
    const query = targetPath ? `?path=${encodeURIComponent(targetPath)}` : '';
    return requestJson<DirectoryBrowseResult>(`/api/fs/browse${query}`);
  },

  pickNativeFolder: () =>
    requestJson<{ cancelled: boolean; workspace: WorkspaceRecord | null }>(
      '/api/fs/pick-native-folder',
      { method: 'POST' },
    ),

  openExternal: (target: 'explorer' | 'vscode', folderPath?: string) =>
    requestJson<{ ok: boolean; path: string }>('/api/workspaces/open-external', {
      method: 'POST',
      body: JSON.stringify({ target, ...(folderPath ? { path: folderPath } : {}) }),
    }),

  triggerFileAction: (filePath: string, action: 'open' | 'reveal' | 'vscode') =>
    requestJson<{ ok: boolean; path: string }>('/api/fs/file-action', {
      method: 'POST',
      body: JSON.stringify({ path: filePath, action }),
    }),

  buildMediaPreviewUrl: (filePath: string) =>
    `/api/fs/media?path=${encodeURIComponent(filePath)}`,

  readLocalTextFile: (filePath: string) =>
    requestJson<LocalTextPreviewResult>(`/api/fs/read-text?path=${encodeURIComponent(filePath)}`),

  refreshHealth: () =>
    requestJson<{ runtimeHealth: RuntimeHealthReport }>('/api/health/refresh', {
      method: 'POST',
    }),

  registerWorkspace: (folderPath: string) =>
    requestJson<{ workspace: WorkspaceRecord }>('/api/workspaces', {
      method: 'POST',
      body: JSON.stringify({ path: folderPath }),
    }),

  selectWorkspace: (workspaceId: string) =>
    requestJson<{ workspace: WorkspaceRecord }>(`/api/workspaces/${workspaceId}/select`, {
      method: 'POST',
    }),

  updateDeskModel: (deskId: DeskId, payload: UpdateDeskModelPayload, workspaceId?: string) => {
    const query = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : '';
    return requestJson<{ desk: DeskLiveState }>(`/api/desks/${deskId}/model${query}`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  resetDesk: (deskId: DeskId, workspaceId?: string) => {
    const query = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : '';
    return requestJson<{ desk: DeskLiveState }>(`/api/desks/${deskId}/reset${query}`, {
      method: 'POST',
    });
  },

  publishContext: (payload: PublishContextPayload & { fromDeskId?: DeskId }) =>
    requestJson<{ sharedContext: SharedContextSnapshot }>('/api/context/publish', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  unlockDeskZone: (deskId: DeskId, workspaceId?: string) =>
    requestJson<{ sharedContext: SharedContextSnapshot }>('/api/context/unlock', {
      method: 'POST',
      body: JSON.stringify({ deskId, ...(workspaceId ? { workspaceId } : {}) }),
    }),

  refreshProjectMap: (workspaceId?: string) =>
    requestJson<{ sharedContext: SharedContextSnapshot }>('/api/context/refresh-map', {
      method: 'POST',
      body: JSON.stringify(workspaceId ? { workspaceId } : {}),
    }),

  fetchNativeCodexSessions: (workspaceId?: string) => {
    const query = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : '';
    return requestJson<{ sessions: NativeCodexSessionItem[] }>(`/api/codex/sessions${query}`);
  },

  fetchNativeSessionEvents: (engine: EngineId, threadId: string) =>
    requestJson<{ threadId: string; linkedTaskId: string | null; events: TaskEventRecord[] }>(
      `/api/${engine === 'antigravity' ? 'antigravity' : 'codex'}/sessions/${encodeURIComponent(threadId)}/events`,
    ),

  createTask: (payload: CreateTaskPayload) =>
    requestJson<{ task: TaskRecord }>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  fetchTaskEvents: (taskId: string) =>
    requestJson<{ events: TaskEventRecord[] }>(`/api/tasks/${taskId}/events`),

  fetchTaskDiff: (taskId: string) =>
    requestJson<{ task: TaskRecord; diff: string }>(`/api/tasks/${taskId}/diff`),

  interruptTask: (taskId: string, force = false) =>
    requestJson<{ task: TaskRecord }>(`/api/tasks/${taskId}/interrupt`, {
      method: 'POST',
      body: JSON.stringify({ force }),
    }),

  steerTask: (taskId: string, payload: SteerTaskPayload) =>
    requestJson<{ task: TaskRecord }>(`/api/tasks/${taskId}/steer`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  crossReviewTask: (taskId: string, payload: CrossReviewPayload = {}) =>
    requestJson<{ task: TaskRecord }>(`/api/tasks/${taskId}/cross-review`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  discardWorktree: (taskId: string) =>
    requestJson<{ task: TaskRecord }>(`/api/tasks/${taskId}/discard`, {
      method: 'POST',
    }),

  mergeWorktree: (taskId: string) =>
    requestJson<{ task: TaskRecord; mergeNote: string }>(`/api/tasks/${taskId}/merge`, {
      method: 'POST',
    }),
};
