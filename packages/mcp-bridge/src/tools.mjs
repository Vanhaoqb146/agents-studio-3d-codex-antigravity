export const MCP_TOOLS = [
  {
    name: 'office_open_project',
    description:
      'Switch Agent Studio 3D to the target project folder and return its Shared Context (project map, active API contracts, locked file zones, and live desk statuses).',
    inputSchema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Absolute path to the project workspace folder on disk.',
        },
      },
      required: ['path'],
    },
  },
  {
    name: 'office_publish_context',
    description:
      'Update Antigravity Lead & UI desk status on the 3D floor, publish agreed API contracts / architectural decisions into Shared Context, and lock UI files currently being edited so Codex avoids collisions.',
    inputSchema: {
      type: 'object',
      properties: {
        workspacePath: { type: 'string' },
        headline: { type: 'string' },
        summary: { type: 'string', description: 'Concise summary of current work or handoff.' },
        apiContracts: {
          type: 'string',
          description: 'Shared TypeScript interfaces, API payload contracts, or key decisions.',
        },
        projectMap: { type: 'string' },
        touchedFiles: { type: 'array', items: { type: 'string' } },
        lockedPaths: {
          type: 'array',
          items: { type: 'string' },
          description: 'Files or folders owned by Antigravity that Codex must NOT modify.',
        },
        visualState: {
          type: 'string',
          enum: [
            'idle',
            'thinking',
            'reading',
            'editing',
            'running_cmd',
            'waiting_approval',
            'interrupted',
            'done',
            'error',
          ],
        },
      },
      required: ['summary'],
    },
  },
  {
    name: 'office_dispatch_codex',
    description:
      'Dispatch a parallel coding or QA task to a Codex specialist desk (codex-logic or codex-qa) with Shared Context automatically attached. Pass workspacePath in multi-project workflows and set notifyWhenDone=true for heavy (>2m) tasks so you can end your turn cleanly at 0 wait tokens and be auto-woken when Codex finishes.',
    inputSchema: {
      type: 'object',
      properties: {
        deskId: { type: 'string', enum: ['codex-logic', 'codex-qa'] },
        prompt: { type: 'string', description: 'Clear engineering task brief for Codex.' },
        title: { type: 'string' },
        workspacePath: {
          type: 'string',
          description: 'Optional workspace folder path to dispatch inside when multiple projects run concurrently.',
        },
        notifyWhenDone: {
          type: 'boolean',
          description: 'Auto-wake your Antigravity session when this Codex task settles (0 tokens spent polling).',
        },
        model: { type: 'string', description: 'Optional Codex model slug override.' },
        effort: { type: 'string', enum: ['low', 'medium', 'high', 'xhigh'] },
        isolationMode: { type: 'string', enum: ['shared-lock', 'worktree', 'direct-readonly'] },
        resumeThreadId: { type: 'string' },
      },
      required: ['deskId', 'prompt'],
    },
  },
  {
    name: 'office_wait_for_desk',
    description:
      'Wait passively (zero token polling) until a running Codex task on codex-logic or codex-qa finishes (or until timeoutSec elapses), returning its final summary, changed files, conflict alerts, and optional unified diff.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Task ID returned by office_dispatch_codex.' },
        deskId: { type: 'string', enum: ['codex-logic', 'codex-qa'] },
        workspacePath: { type: 'string' },
        timeoutSec: {
          type: 'number',
          description:
            'Maximum seconds to wait per call (default 120, capped at 150 to stay safely under Antigravity 3m0s MCP client timeout). If timedOut is true while status is still running, you can end your turn cleanly and Studio will auto-wake you when Codex finishes.',
        },
        includeDiff: { type: 'boolean' },
      },
    },
  },
  {
    name: 'office_get_desk_status',
    description:
      'Read compact live progress, completion summary, changed files, zone conflict alerts, and optional unified git diff from Codex desks without re-scanning the repository.',
    inputSchema: {
      type: 'object',
      properties: {
        deskId: { type: 'string', enum: ['agy-lead', 'codex-logic', 'codex-qa'] },
        taskId: { type: 'string' },
        workspacePath: { type: 'string' },
        includeDiff: { type: 'boolean' },
      },
    },
  },
  {
    name: 'office_interrupt_desk',
    description:
      'Immediately interrupt/stop a running Codex task in Agent Studio 3D using 2-stage Windows process-tree termination.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        deskId: { type: 'string', enum: ['codex-logic', 'codex-qa'] },
        workspacePath: { type: 'string' },
      },
    },
  },
];

async function apiJson(baseUrl, pathname, method = 'GET', body = undefined) {
  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status} calling ${pathname}`);
  }
  return data;
}

async function fetchWorkspaceScopedSnapshot(baseUrl, workspacePath) {
  const initial = await apiJson(baseUrl, '/api/snapshot', 'GET');
  if (!workspacePath || !String(workspacePath).trim()) {
    return initial;
  }
  const normalized = String(workspacePath).trim().replace(/[\\/]+$/, '').toLowerCase();
  const matched = (initial.workspaces ?? []).find(
    (w) => String(w.path ?? '').trim().replace(/[\\/]+$/, '').toLowerCase() === normalized,
  );
  if (!matched || matched.id === initial.activeWorkspace?.id) {
    return initial;
  }
  return apiJson(baseUrl, `/api/snapshot?workspaceId=${encodeURIComponent(matched.id)}`, 'GET');
}

function compactTaskSummary(taskDetail) {
  if (!taskDetail) {
    return null;
  }
  return {
    id: taskDetail.id,
    workspaceId: taskDetail.workspaceId,
    deskId: taskDetail.deskId,
    title: taskDetail.title,
    status: taskDetail.status,
    model: taskDetail.model,
    effort: taskDetail.effort,
    lastOutputSummary: taskDetail.lastOutputSummary,
    errorMessage: taskDetail.errorMessage,
    changedFiles: taskDetail.gitSummary?.changedFiles ?? [],
    conflictFiles: taskDetail.conflictFiles ?? [],
    updatedAt: taskDetail.updatedAt,
  };
}

export async function executeOfficeTool(name, args, options) {
  const { baseUrl, webUrl, ensureAwake } = options;
  await ensureAwake();

  if (name === 'office_open_project') {
    const { workspace } = await apiJson(baseUrl, '/api/workspaces', 'POST', { path: args.path });
    const snapshot = await apiJson(
      baseUrl,
      `/api/snapshot?workspaceId=${encodeURIComponent(workspace.id)}`,
      'GET',
    );
    return {
      workspace,
      sharedContext: snapshot.sharedContext,
      desks: snapshot.desks.map((d) => ({
        id: d.definition.id,
        title: d.definition.title,
        visualState: d.visualState,
        model: d.modelConfig,
        lockedPaths: d.lockedPaths,
      })),
      studioWebUrl: webUrl,
    };
  }

  if (name === 'office_publish_context') {
    const { sharedContext } = await apiJson(baseUrl, '/api/context/publish', 'POST', {
      ...args,
      fromDeskId: 'agy-lead',
    });
    return { ok: true, sharedContext, studioWebUrl: webUrl };
  }

  if (name === 'office_dispatch_codex') {
    const snapshot = await fetchWorkspaceScopedSnapshot(baseUrl, args.workspacePath);
    const workspaceId = snapshot.activeWorkspace?.id ?? '';
    const { task } = await apiJson(baseUrl, '/api/tasks', 'POST', {
      workspaceId,
      workspacePath: args.workspacePath,
      deskId: args.deskId,
      prompt: args.prompt,
      title: args.title,
      model: args.model,
      effort: args.effort,
      isolationMode: args.isolationMode,
      resumeThreadId: args.resumeThreadId,
      notifyWhenDone: Boolean(args.notifyWhenDone),
      injectSharedContext: true,
    });
    return {
      taskId: task.id,
      workspaceId: task.workspaceId,
      deskId: task.deskId,
      status: task.status,
      model: task.model,
      effort: task.effort,
      isolationMode: task.isolationMode,
      autoWakeArmed: Boolean(args.notifyWhenDone),
      monitorUrl: webUrl,
    };
  }

  if (name === 'office_wait_for_desk') {
    let targetTaskId = args.taskId;
    const resolveDeskTaskId = async () => {
      const snapshot = await fetchWorkspaceScopedSnapshot(baseUrl, args.workspacePath);
      const targetDesk = args.deskId ?? 'codex-logic';
      const deskObj = snapshot.desks.find((d) => d.definition.id === targetDesk);
      return (
        deskObj?.activeTaskId ??
        snapshot.tasks.find((t) => t.deskId === targetDesk)?.id ??
        null
      );
    };

    if (!targetTaskId) {
      targetTaskId = await resolveDeskTaskId();
    }
    if (!targetTaskId) {
      throw new Error('Không tìm thấy task nào đang chạy hoặc vừa chạy trên bàn Codex được chọn.');
    }

    const requestedSec = Number(args.timeoutSec);
    const effectiveSec =
      Number.isFinite(requestedSec) && requestedSec > 0 ? requestedSec : 120;
    const timeoutMs = Math.max(1000, Math.min(150_000, Math.round(effectiveSec * 1000)));
    let waitRes;
    try {
      waitRes = await apiJson(
        baseUrl,
        `/api/tasks/${targetTaskId}/wait?timeoutMs=${timeoutMs}&armWake=1`,
        'GET',
      );
    } catch (err) {
      if (args.deskId && err instanceof Error && err.message.includes('Không tìm thấy task')) {
        const fallbackId = await resolveDeskTaskId();
        if (fallbackId && fallbackId !== targetTaskId) {
          targetTaskId = fallbackId;
          waitRes = await apiJson(
            baseUrl,
            `/api/tasks/${targetTaskId}/wait?timeoutMs=${timeoutMs}&armWake=1`,
            'GET',
          );
        } else {
          throw err;
        }
      } else {
        throw err;
      }
    }
    let diff = null;
    let taskDetail = waitRes.task;
    if (args.includeDiff && !waitRes.timedOut) {
      const diffRes = await apiJson(baseUrl, `/api/tasks/${targetTaskId}/diff`, 'GET');
      taskDetail = diffRes.task;
      diff = diffRes.diff;
    }
    return {
      timedOut: waitRes.timedOut,
      taskId: taskDetail.id,
      deskId: taskDetail.deskId,
      status: taskDetail.status,
      finalSummary: taskDetail.lastOutputSummary,
      changedFiles: taskDetail.gitSummary?.changedFiles ?? [],
      conflictFiles: taskDetail.conflictFiles ?? [],
      errorMessage: taskDetail.errorMessage,
      diff,
      note: waitRes.timedOut
        ? 'Codex vẫn đang chạy quá ngưỡng 1 lượt chờ (>120s). Studio ĐÃ BẬT TỰ ĐỘNG ĐÁNH THỨC phiên này khi Codex xong: nếu bạn đã code xong phần việc của mình, hãy kết thúc lượt ngay để tốn 0 token chờ thay vì gọi lặp poll!'
        : undefined,
    };
  }

  if (name === 'office_get_desk_status') {
    const snapshot = await fetchWorkspaceScopedSnapshot(baseUrl, args.workspacePath);
    const desks = args.deskId
      ? snapshot.desks.filter((d) => d.definition.id === args.deskId)
      : snapshot.desks;

    let targetTaskId = args.taskId;
    let taskDetail = targetTaskId
      ? snapshot.tasks.find((t) => t.id === targetTaskId) ?? null
      : null;

    if (!taskDetail && args.deskId) {
      const desk = desks[0];
      targetTaskId =
        desk?.activeTaskId ??
        snapshot.tasks.find((t) => t.deskId === args.deskId)?.id ??
        undefined;
      taskDetail = targetTaskId
        ? snapshot.tasks.find((t) => t.id === targetTaskId) ?? null
        : null;
    }
    let diff = null;
    if (targetTaskId && args.includeDiff) {
      const diffRes = await apiJson(baseUrl, `/api/tasks/${targetTaskId}/diff`, 'GET');
      taskDetail = diffRes.task;
      diff = diffRes.diff;
    }

    return {
      activeWorkspace: snapshot.activeWorkspace
        ? { id: snapshot.activeWorkspace.id, name: snapshot.activeWorkspace.name, path: snapshot.activeWorkspace.path }
        : null,
      desks: desks.map((d) => ({
        id: d.definition.id,
        title: d.definition.title,
        visualState: d.visualState,
        headline: d.headline,
        detail: d.detail,
        model: d.modelConfig,
        lockedPaths: d.lockedPaths,
      })),
      task: compactTaskSummary(taskDetail),
      diff,
      recentHandoffs: (snapshot.sharedContext?.recentHandoffs ?? []).slice(0, 3).map((h) => ({
        fromDeskId: h.fromDeskId,
        summary: h.summary,
        createdAt: h.createdAt,
      })),
    };
  }

  if (name === 'office_interrupt_desk') {
    if (args.taskId) {
      const { task } = await apiJson(baseUrl, `/api/tasks/${args.taskId}/interrupt`, 'POST', {
        force: false,
      });
      return { interrupted: true, task: compactTaskSummary(task) };
    }
    const snapshot = await fetchWorkspaceScopedSnapshot(baseUrl, args.workspacePath);
    const deskId = args.deskId ?? 'codex-logic';
    const wsQuery = snapshot.activeWorkspace?.id
      ? `?workspaceId=${encodeURIComponent(snapshot.activeWorkspace.id)}`
      : '';
    const { task } = await apiJson(baseUrl, `/api/desks/${deskId}/interrupt${wsQuery}`, 'POST', {
      force: false,
    });
    return { interrupted: Boolean(task), task: compactTaskSummary(task) };
  }

  throw new Error(`Unknown MCP tool: ${name}`);
}

export async function handleMcpJsonRpc(request, options) {
  const { id, method, params } = request;

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: params?.protocolVersion ?? '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'agent-studio-office', version: '0.2.0' },
      },
    };
  }

  if (method === 'notifications/initialized' || id === undefined) {
    return null;
  }

  if (method === 'ping') {
    return { jsonrpc: '2.0', id, result: {} };
  }

  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
  }

  if (method === 'tools/call') {
    try {
      const data = await executeOfficeTool(params?.name, params?.arguments ?? {}, options);
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
        },
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: msg }],
        },
      };
    }
  }

  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}
