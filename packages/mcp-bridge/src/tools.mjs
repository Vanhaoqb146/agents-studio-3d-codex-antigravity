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
      'Dispatch a parallel coding or QA task to a Codex specialist desk (codex-logic for Backend/API/DB/Tests/Algorithms, or codex-qa for independent QA & integration review) with Shared Context automatically attached. Returns immediately so you can continue coding UI/architecture in parallel, then call office_wait_for_desk when ready to collect Codex results.',
    inputSchema: {
      type: 'object',
      properties: {
        deskId: { type: 'string', enum: ['codex-logic', 'codex-qa'] },
        prompt: { type: 'string', description: 'Clear engineering task brief for Codex.' },
        title: { type: 'string' },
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
        timeoutSec: {
          type: 'number',
          description: 'Maximum seconds to wait (default 180, max 300).',
        },
        includeDiff: { type: 'boolean' },
      },
    },
  },
  {
    name: 'office_get_desk_status',
    description:
      'Read live progress, completion summary, changed files, zone conflict alerts, and optional unified git diff from Codex desks without re-scanning the repository.',
    inputSchema: {
      type: 'object',
      properties: {
        deskId: { type: 'string', enum: ['agy-lead', 'codex-logic', 'codex-qa'] },
        taskId: { type: 'string' },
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

export async function executeOfficeTool(name, args, options) {
  const { baseUrl, webUrl, ensureAwake } = options;
  await ensureAwake();

  if (name === 'office_open_project') {
    const { workspace } = await apiJson(baseUrl, '/api/workspaces', 'POST', { path: args.path });
    const snapshot = await apiJson(baseUrl, '/api/snapshot', 'GET');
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
    const snapshot = await apiJson(baseUrl, '/api/snapshot', 'GET');
    const workspaceId = snapshot.activeWorkspace?.id ?? '';
    const { task } = await apiJson(baseUrl, '/api/tasks', 'POST', {
      workspaceId,
      deskId: args.deskId,
      prompt: args.prompt,
      title: args.title,
      model: args.model,
      effort: args.effort,
      isolationMode: args.isolationMode,
      resumeThreadId: args.resumeThreadId,
      injectSharedContext: true,
    });
    return {
      taskId: task.id,
      deskId: task.deskId,
      status: task.status,
      model: task.model,
      effort: task.effort,
      isolationMode: task.isolationMode,
      monitorUrl: webUrl,
    };
  }

  if (name === 'office_wait_for_desk') {
    let targetTaskId = args.taskId;
    if (!targetTaskId) {
      const snapshot = await apiJson(baseUrl, '/api/snapshot', 'GET');
      const targetDesk = args.deskId ?? 'codex-logic';
      const deskObj = snapshot.desks.find((d) => d.definition.id === targetDesk);
      targetTaskId =
        deskObj?.activeTaskId ??
        snapshot.tasks.find((t) => t.deskId === targetDesk)?.id ??
        null;
    }
    if (!targetTaskId) {
      throw new Error('Không tìm thấy task nào đang chạy hoặc vừa chạy trên bàn Codex được chọn.');
    }

    const timeoutMs = Math.max(
      1000,
      Math.min(300_000, Math.round((Number(args.timeoutSec) || 180) * 1000)),
    );
    const waitRes = await apiJson(
      baseUrl,
      `/api/tasks/${targetTaskId}/wait?timeoutMs=${timeoutMs}`,
      'GET',
    );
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
    };
  }

  if (name === 'office_get_desk_status') {
    const snapshot = await apiJson(baseUrl, '/api/snapshot', 'GET');
    const desks = args.deskId
      ? snapshot.desks.filter((d) => d.definition.id === args.deskId)
      : snapshot.desks;

    let targetTaskId = args.taskId;
    if (!targetTaskId && args.deskId) {
      const desk = desks[0];
      targetTaskId =
        desk?.activeTaskId ??
        snapshot.tasks.find((t) => t.deskId === args.deskId)?.id ??
        undefined;
    }

    let taskDetail = targetTaskId
      ? snapshot.tasks.find((t) => t.id === targetTaskId) ?? null
      : null;
    let diff = null;
    if (targetTaskId && args.includeDiff) {
      const diffRes = await apiJson(baseUrl, `/api/tasks/${targetTaskId}/diff`, 'GET');
      taskDetail = diffRes.task;
      diff = diffRes.diff;
    }

    return {
      activeWorkspace: snapshot.activeWorkspace,
      desks: desks.map((d) => ({
        id: d.definition.id,
        title: d.definition.title,
        visualState: d.visualState,
        headline: d.headline,
        detail: d.detail,
        model: d.modelConfig,
        lockedPaths: d.lockedPaths,
      })),
      task: taskDetail,
      diff,
      recentHandoffs: snapshot.sharedContext?.recentHandoffs?.slice(0, 5) ?? [],
    };
  }

  if (name === 'office_interrupt_desk') {
    if (args.taskId) {
      const { task } = await apiJson(baseUrl, `/api/tasks/${args.taskId}/interrupt`, 'POST', {
        force: false,
      });
      return { interrupted: true, task };
    }
    const deskId = args.deskId ?? 'codex-logic';
    const { task } = await apiJson(baseUrl, `/api/desks/${deskId}/interrupt`, 'POST', {
      force: false,
    });
    return { interrupted: Boolean(task), task };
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
