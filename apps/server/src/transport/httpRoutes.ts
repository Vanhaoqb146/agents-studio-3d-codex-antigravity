import fs from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { DESK_VISUAL_STATES, type DeskId } from '@agent-studio/shared';
import { ALLOWED_LOCAL_ORIGINS } from '../config.ts';
import type { StudioOrchestrator } from '../application/studioOrchestrator.ts';
import { pickNativeWindowsFolder } from '../git/nativeFolderDialog.ts';
import { browseLocalDirectories } from '../git/pathNormalizer.ts';
import { openInExternalTarget } from '../process/editorLauncher.ts';
import {
  LocalFileAccessDeniedError,
  readSafeLocalTextFile,
  resolveSafeLocalMediaFile,
  triggerLocalFileAction,
} from '../process/localFileGateway.ts';

export const STUDIO_FASTIFY_OPTIONS = {
  logger: false,
  bodyLimit: 64 * 1024 * 1024, // 64 MiB to comfortably support up to 4 high-res pasted screenshots
} as const;

const deskIdSchema = z.enum(['agy-lead', 'codex-logic', 'codex-qa']);
const isolationModeSchema = z.enum(['shared-lock', 'worktree', 'direct-readonly']);
const effortSchema = z.enum(['low', 'medium', 'high', 'xhigh']);
const visualStateSchema = z.enum(DESK_VISUAL_STATES);

const pastedImageSchema = z.object({
  name: z.string().max(120),
  dataUrl: z.string().max(15_000_000),
});

const registerWorkspaceSchema = z.object({
  path: z.string().min(1, 'Đường dẫn thư mục không được để trống'),
});

const openExternalSchema = z.object({
  target: z.enum(['explorer', 'vscode']),
  path: z.string().optional(),
});

const updateDeskModelSchema = z.object({
  model: z.string().nullable(),
  effort: effortSchema,
});

const publishContextSchema = z.object({
  workspaceId: z.string().optional(),
  workspacePath: z.string().optional(),
  fromDeskId: deskIdSchema.optional(),
  headline: z.string().max(140).optional(),
  summary: z.string().min(1, 'Tóm tắt ngữ cảnh không được để trống'),
  apiContracts: z.string().optional(),
  projectMap: z.string().optional(),
  touchedFiles: z.array(z.string()).optional(),
  lockedPaths: z.array(z.string()).optional(),
  visualState: visualStateSchema.optional(),
});

const createTaskSchema = z.object({
  workspaceId: z.string().default(''),
  workspacePath: z.string().optional(),
  deskId: deskIdSchema,
  prompt: z.string().min(2, 'Nội dung giao việc quá ngắn'),
  title: z.string().max(120).optional(),
  isolationMode: isolationModeSchema.optional(),
  model: z.string().nullable().optional(),
  effort: effortSchema.optional(),
  resumeThreadId: z.string().optional(),
  targetPaths: z.array(z.string()).optional(),
  imageBase64List: z.array(pastedImageSchema).max(4).optional(),
  injectSharedContext: z.boolean().optional(),
  fullApproval: z.boolean().optional(),
  autoOrchestrate: z.boolean().optional(),
  notifyWhenDone: z.boolean().optional(),
  dryRun: z.boolean().optional(),
});

const steerTaskSchema = z.object({
  instruction: z.string().min(2, 'Nội dung nắn hướng không được để trống'),
  model: z.string().nullable().optional(),
  effort: effortSchema.optional(),
  imageBase64List: z.array(pastedImageSchema).max(4).optional(),
  fullApproval: z.boolean().optional(),
  autoOrchestrate: z.boolean().optional(),
});

const fileActionSchema = z.object({
  path: z.string().min(1, 'Đường dẫn file không được để trống'),
  action: z.enum(['open', 'reveal', 'vscode']),
});

const interruptSchema = z.object({
  force: z.boolean().optional(),
});

const crossReviewSchema = z.object({
  reviewerDeskId: deskIdSchema.optional(),
  extraFocus: z.string().max(500).optional(),
});

export function registerHttpRoutes(app: FastifyInstance, orchestrator: StudioOrchestrator): void {
  app.addHook('onRequest', async (req, reply) => {
    const origin = req.headers.origin;
    if (origin && !ALLOWED_LOCAL_ORIGINS.has(origin)) {
      return reply.code(403).send({ error: 'Origin không được phép truy cập Local Orchestrator.' });
    }
  });

  app.setErrorHandler((err, _req, reply) => {
    const fastifyStatus =
      typeof (err as { statusCode?: unknown }).statusCode === 'number'
        ? (err as { statusCode: number }).statusCode
        : null;
    const status =
      err instanceof z.ZodError
        ? 400
        : err instanceof LocalFileAccessDeniedError
          ? 403
          : fastifyStatus && fastifyStatus >= 400
            ? fastifyStatus
            : 422;
    const message =
      err instanceof z.ZodError
        ? err.issues.map((i) => i.message).join('; ')
        : fastifyStatus === 413
          ? 'Dữ liệu ảnh đính kèm vượt quá giới hạn cho phép (64 MB).'
          : err instanceof Error
            ? err.message
            : 'Lỗi không xác định';
    reply.code(status).send({ error: message });
  });

  app.get('/api/snapshot', async (req) => {
    const query = z.object({ workspaceId: z.string().optional() }).parse(req.query);
    return orchestrator.getSnapshot(query.workspaceId);
  });

  app.get('/api/usage', async () => ({ quotaUsage: orchestrator.getQuotaUsage() }));

  app.post('/api/usage/refresh', async () => ({
    quotaUsage: await orchestrator.refreshQuotaUsage(),
  }));

  app.get('/api/fs/browse', async (req) => {
    const query = z.object({ path: z.string().optional() }).parse(req.query);
    return browseLocalDirectories(query.path);
  });

  app.get('/api/fs/media', async (req, reply) => {
    const query = z.object({ path: z.string().min(1) }).parse(req.query);
    const activePath = orchestrator.getSnapshot().activeWorkspace?.path ?? null;
    const resolved = resolveSafeLocalMediaFile(query.path, {
      allowedWorkspaceRoots: orchestrator.getAllowedWorkspaceRoots(),
      activeWorkspacePath: activePath,
      referencedFileTexts: orchestrator.getReferencedTaskTexts(),
    });
    reply.header('Content-Type', resolved.mimeType);
    reply.header('Accept-Ranges', 'bytes');
    reply.header('Cache-Control', 'no-cache');
    if (resolved.isSvg) {
      reply.header('Content-Security-Policy', 'sandbox');
    }

    const rangeHeader = req.headers.range;
    if (typeof rangeHeader === 'string' && resolved.sizeBytes > 0) {
      const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
      if (!match) {
        reply.code(416);
        reply.header('Content-Range', `bytes */${resolved.sizeBytes}`);
        return { error: 'Invalid Range header' };
      }
      const start = match[1] ? Number(match[1]) : 0;
      const requestedEnd = match[2] ? Number(match[2]) : resolved.sizeBytes - 1;
      const end = Math.min(requestedEnd, resolved.sizeBytes - 1);
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= resolved.sizeBytes) {
        reply.code(416);
        reply.header('Content-Range', `bytes */${resolved.sizeBytes}`);
        return { error: 'Requested range not satisfiable' };
      }
      reply.code(206);
      reply.header('Content-Range', `bytes ${start}-${end}/${resolved.sizeBytes}`);
      reply.header('Content-Length', String(end - start + 1));
      return reply.send(fs.createReadStream(resolved.filePath, { start, end }));
    }

    reply.header('Content-Length', String(resolved.sizeBytes));
    return reply.send(fs.createReadStream(resolved.filePath));
  });

  app.get('/api/fs/read-text', async (req) => {
    const query = z.object({ path: z.string().min(1) }).parse(req.query);
    const activePath = orchestrator.getSnapshot().activeWorkspace?.path ?? null;
    return readSafeLocalTextFile(query.path, {
      allowedWorkspaceRoots: orchestrator.getAllowedWorkspaceRoots(),
      activeWorkspacePath: activePath,
      referencedFileTexts: orchestrator.getReferencedTaskTexts(),
    });
  });

  app.post('/api/fs/file-action', async (req) => {
    const body = fileActionSchema.parse(req.body);
    const activePath = orchestrator.getSnapshot().activeWorkspace?.path ?? null;
    const resolvedPath = triggerLocalFileAction(body.path, body.action, {
      allowedWorkspaceRoots: orchestrator.getAllowedWorkspaceRoots(),
      activeWorkspacePath: activePath,
      referencedFileTexts: orchestrator.getReferencedTaskTexts(),
    });
    return { ok: true, path: resolvedPath };
  });

  app.post('/api/fs/pick-native-folder', async () => {
    const activePath = orchestrator.getSnapshot().activeWorkspace?.path;
    const chosen = await pickNativeWindowsFolder(activePath);
    if (!chosen) {
      return { cancelled: true, workspace: null };
    }
    const workspace = orchestrator.registerWorkspace(chosen);
    return { cancelled: false, workspace };
  });

  app.post('/api/workspaces/open-external', async (req) => {
    const body = openExternalSchema.parse(req.body);
    const targetPath = body.path || orchestrator.getSnapshot().activeWorkspace?.path;
    if (!targetPath) {
      throw new Error('Chưa có thư mục dự án đang mở.');
    }
    const openedPath = openInExternalTarget(
      targetPath,
      body.target,
      orchestrator.getAllowedWorkspaceRoots(),
    );
    return { ok: true, path: openedPath };
  });

  app.post('/api/health/refresh', async () => ({
    runtimeHealth: orchestrator.refreshHealthAndPulses(),
  }));

  app.post('/api/workspaces', async (req) => {
    const body = registerWorkspaceSchema.parse(req.body);
    return { workspace: orchestrator.registerWorkspace(body.path) };
  });

  app.post('/api/workspaces/:id/select', async (req) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
    return { workspace: orchestrator.selectWorkspace(id) };
  });

  app.get('/api/context', async (req) => {
    const query = z.object({ workspaceId: z.string().optional() }).parse(req.query);
    return { sharedContext: orchestrator.getSharedContext(query.workspaceId) };
  });

  app.post('/api/context/publish', async (req) => {
    const body = publishContextSchema.parse(req.body);
    const sharedContext = orchestrator.publishContext(body, body.fromDeskId ?? 'agy-lead');
    return { sharedContext };
  });

  app.post('/api/context/unlock', async (req) => {
    const { deskId, workspaceId } = z
      .object({ deskId: deskIdSchema, workspaceId: z.string().optional() })
      .parse(req.body);
    return { sharedContext: orchestrator.unlockDeskZone(deskId, workspaceId) };
  });

  app.post('/api/context/refresh-map', async (req) => {
    const body = z
      .object({ workspaceId: z.string().optional() })
      .parse(req.body ?? {});
    return { sharedContext: orchestrator.refreshProjectMap(body.workspaceId) };
  });

  app.get('/api/codex/sessions', async (req) => {
    const query = z.object({ workspaceId: z.string().optional() }).parse(req.query);
    return { sessions: orchestrator.getNativeCodexSessions(query.workspaceId) };
  });

  app.get('/api/codex/sessions/:threadId/events', async (req) => {
    const { threadId } = z.object({ threadId: z.string().min(1) }).parse(req.params);
    return orchestrator.getNativeSessionEvents('codex', threadId);
  });

  app.get('/api/antigravity/sessions', async (req) => {
    const query = z.object({ workspaceId: z.string().optional() }).parse(req.query);
    return { sessions: orchestrator.getNativeAgySessions(query.workspaceId) };
  });

  app.get('/api/antigravity/sessions/:threadId/events', async (req) => {
    const { threadId } = z.object({ threadId: z.string().min(1) }).parse(req.params);
    return orchestrator.getNativeSessionEvents('antigravity', threadId);
  });

  app.post('/api/desks/:deskId/model', async (req) => {
    const { deskId } = z.object({ deskId: deskIdSchema }).parse(req.params);
    const query = z.object({ workspaceId: z.string().optional() }).parse(req.query);
    const body = updateDeskModelSchema.parse(req.body);
    return { desk: orchestrator.updateDeskModel(deskId as DeskId, body, query.workspaceId) };
  });

  app.post('/api/desks/:deskId/reset', async (req) => {
    const { deskId } = z.object({ deskId: deskIdSchema }).parse(req.params);
    const query = z.object({ workspaceId: z.string().optional() }).parse(req.query);
    return { desk: orchestrator.resetDeskIfIdle(deskId as DeskId, query.workspaceId) };
  });

  app.post('/api/desks/:deskId/interrupt', async (req) => {
    const { deskId } = z.object({ deskId: deskIdSchema }).parse(req.params);
    const query = z.object({ workspaceId: z.string().optional() }).parse(req.query);
    const body = req.body ? interruptSchema.parse(req.body) : {};
    const task = await orchestrator.interruptDesk(
      deskId as DeskId,
      Boolean(body.force),
      query.workspaceId,
    );
    return { task };
  });

  app.post('/api/tasks', async (req) => {
    const body = createTaskSchema.parse(req.body);
    return { task: orchestrator.createAndStartTask(body) };
  });

  app.get('/api/tasks/:id/events', async (req) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
    return { events: orchestrator.listTaskEvents(id) };
  });

  app.get('/api/tasks/:id/diff', async (req) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
    return orchestrator.getTaskDiff(id);
  });

  app.get('/api/tasks/:id/wait', async (req) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
    const query = z
      .object({
        timeoutMs: z.coerce.number().int().min(500).max(300_000).optional(),
        armWake: z.coerce.boolean().optional(),
      })
      .parse(req.query);
    return orchestrator.waitForTaskSettled(
      id,
      query.timeoutMs ?? 150_000,
      Boolean(query.armWake),
    );
  });

  app.post('/api/tasks/:id/interrupt', async (req) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
    const body = req.body ? interruptSchema.parse(req.body) : {};
    const task = await orchestrator.interruptTask(id, Boolean(body.force));
    return { task };
  });

  app.post('/api/tasks/:id/steer', async (req) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
    const body = steerTaskSchema.parse(req.body);
    return { task: orchestrator.steerTask(id, body) };
  });

  app.post('/api/tasks/:id/cross-review', async (req) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
    const body = req.body ? crossReviewSchema.parse(req.body) : {};
    return { task: orchestrator.sendToCrossReview(id, body) };
  });

  app.post('/api/tasks/:id/discard', async (req) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
    return { task: orchestrator.discardTaskWorktree(id) };
  });

  app.post('/api/tasks/:id/merge', async (req) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params);
    return orchestrator.mergeTaskWorktree(id);
  });
}
