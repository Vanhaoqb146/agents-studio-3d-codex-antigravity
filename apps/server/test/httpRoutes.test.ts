import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AgentRuntimeAdapter } from '../src/adapters/runtimeAdapter.ts';
import { buildAntigravityPrompt } from '../src/adapters/antigravityAdapter.ts';
import { DEFAULT_DESK_DEFINITIONS } from '@agent-studio/shared';
import { handleMcpJsonRpc } from '../../../packages/mcp-bridge/src/tools.mjs';
import { openStudioDatabase } from '../src/persistence/database.ts';
import { StudioRepository } from '../src/persistence/studioRepository.ts';
import { StudioOrchestrator } from '../src/application/studioOrchestrator.ts';
import {
  extractReferencedFilePathsFromTexts,
  assertSafeLocalFileAccess,
} from '../src/process/localFileGateway.ts';
import { registerHttpRoutes, STUDIO_FASTIFY_OPTIONS } from '../src/transport/httpRoutes.ts';
import { registerStaticWebAssets } from '../src/transport/staticWebAssets.ts';
import { AutoExitController } from '../src/process/autoExitController.ts';
import { normalizeUserFolderPath } from '../src/git/pathNormalizer.ts';

describe('Windows quoted path normalization & directory browser', () => {
  it('strips wrapping double/single/smart quotes from Windows Copy-as-path strings', () => {
    const sample = path.resolve(os.tmpdir(), 'demo-folder');
    expect(normalizeUserFolderPath(`"${sample}"`)).toBe(sample);
    expect(normalizeUserFolderPath(`  '${sample}'  `)).toBe(sample);
    expect(normalizeUserFolderPath(`“${sample}”`)).toBe(sample);
  });
});

describe('HTTP Routes & Localhost Origin Guard', () => {
  let tempDir = '';

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-studio-http-'));
    fs.mkdirSync(path.join(tempDir, 'sub-project'), { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('serves studio snapshot, browses folders, accepts quoted paths, and blocks foreign origins', async () => {
    const db = openStudioDatabase(path.join(tempDir, 'http.sqlite'));
    const repo = new StudioRepository(db);
    const orchestrator = new StudioOrchestrator({
      repo,
      defaultWorkspacePath: tempDir,
    });

    const app = Fastify();
    registerHttpRoutes(app, orchestrator);
    await app.ready();

    const okRes = await app.inject({
      method: 'GET',
      url: '/api/snapshot',
      headers: { origin: 'http://127.0.0.1:5173' },
    });
    expect(okRes.statusCode).toBe(200);
    const body = okRes.json();
    expect(body.desks).toHaveLength(3);
    expect(body.runtimeHealth.git.available).toBe(true);
    expect(body.modelCatalog.codexModels.length).toBeGreaterThan(0);

    // Update desk model & effort
    const modelRes = await app.inject({
      method: 'POST',
      url: '/api/desks/codex-logic/model',
      payload: { model: 'gpt-6.1-terra', effort: 'high' },
    });
    expect(modelRes.statusCode).toBe(200);
    expect(modelRes.json().desk.modelConfig.model).toBe('gpt-6.1-terra');

    // Publish shared context from Antigravity desk
    const ctxRes = await app.inject({
      method: 'POST',
      url: '/api/context/publish',
      payload: {
        summary: 'Chốt schema OrderItem và khóa thư mục UI',
        apiContracts: 'interface OrderItem { id: string; price: number }',
        lockedPaths: ['apps/web/src/components'],
      },
    });
    expect(ctxRes.statusCode).toBe(200);
    expect(ctxRes.json().sharedContext.lockedZones['agy-lead']).toContain(
      'apps/web/src/components',
    );
    expect(ctxRes.json().sharedContext.stats.contractsBudget).toBe(3200);

    // Refresh auto project map endpoint
    const refreshMapRes = await app.inject({
      method: 'POST',
      url: '/api/context/refresh-map',
      payload: {},
    });
    expect(refreshMapRes.statusCode).toBe(200);
    expect(refreshMapRes.json().sharedContext.projectMap).toContain('## Structure (depth 2)');
    expect(refreshMapRes.json().sharedContext.stats.mapAutoManaged).toBe(true);

    // Browse API returns child directories
    const browseRes = await app.inject({
      method: 'GET',
      url: `/api/fs/browse?path=${encodeURIComponent(`"${tempDir}"`)}`,
    });
    expect(browseRes.statusCode).toBe(200);
    expect(browseRes.json().directories[0]?.name).toBe('sub-project');

    // Register workspace with Windows Copy-as-path double quotes
    const subProjectQuoted = `"${path.join(tempDir, 'sub-project')}"`;
    const registerRes = await app.inject({
      method: 'POST',
      url: '/api/workspaces',
      payload: { path: subProjectQuoted },
    });
    expect(registerRes.statusCode).toBe(200);
    expect(registerRes.json().workspace.name).toBe('sub-project');

    const blockedRes = await app.inject({
      method: 'POST',
      url: '/api/health/refresh',
      headers: { origin: 'https://evil.example.com' },
    });
    expect(blockedRes.statusCode).toBe(403);

    // Media preview gateway serves workspace images (200) and blocks .env secrets (403)
    const samplePng = path.join(tempDir, 'sub-project', 'preview.png');
    fs.writeFileSync(samplePng, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const mediaOk = await app.inject({
      method: 'GET',
      url: `/api/fs/media?path=${encodeURIComponent(samplePng)}`,
    });
    expect(mediaOk.statusCode).toBe(200);
    expect(mediaOk.headers['content-type']).toBe('image/png');
    expect(mediaOk.headers['accept-ranges']).toBe('bytes');

    // HTTP 206 Range streaming for video/media seeking
    const rangeRes = await app.inject({
      method: 'GET',
      url: `/api/fs/media?path=${encodeURIComponent(samplePng)}`,
      headers: { range: 'bytes=0-3' },
    });
    expect(rangeRes.statusCode).toBe(206);
    expect(rangeRes.headers['content-range']).toBe('bytes 0-3/8');
    expect(rangeRes.rawPayload.length).toBe(4);

    // Text/Markdown preview endpoint reads .md safely and blocks binary/.env
    const guideMd = path.join(tempDir, 'sub-project', 'GUIDE.md');
    fs.writeFileSync(guideMd, '# Guide\nHello Studio', 'utf8');
    const mdRes = await app.inject({
      method: 'GET',
      url: `/api/fs/read-text?path=${encodeURIComponent('GUIDE.md')}`,
    });
    expect(mdRes.statusCode).toBe(200);
    expect(mdRes.json().isMarkdown).toBe(true);
    expect(mdRes.json().content).toContain('# Guide');

    const binaryBlocked = await app.inject({
      method: 'GET',
      url: `/api/fs/read-text?path=${encodeURIComponent(samplePng)}`,
    });
    expect(binaryBlocked.statusCode).toBe(403);

    // Relative path inside active workspace (sub-project) also resolves cleanly
    const relMediaOk = await app.inject({
      method: 'GET',
      url: `/api/fs/media?path=${encodeURIComponent('preview.png')}`,
    });
    expect(relMediaOk.statusCode).toBe(200);

    const secretEnv = path.join(tempDir, 'sub-project', '.env');
    fs.writeFileSync(secretEnv, 'SECRET_KEY=123', 'utf8');
    const envBlocked = await app.inject({
      method: 'GET',
      url: `/api/fs/media?path=${encodeURIComponent(secretEnv)}`,
    });
    expect(envBlocked.statusCode).toBe(403);

    // Security boundary on POST /api/workspaces/open-external:
    // 1. Must block opening individual files (e.g. .env or auth.json) even inside workspace
    const openFileBlocked = await app.inject({
      method: 'POST',
      url: '/api/workspaces/open-external',
      payload: { target: 'vscode', path: secretEnv },
    });
    expect(openFileBlocked.statusCode).toBe(403);

    // 2. Must block opening arbitrary unregistered folders outside workspace roots
    const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'outside-unregistered-'));
    try {
      const openOutsideBlocked = await app.inject({
        method: 'POST',
        url: '/api/workspaces/open-external',
        payload: { target: 'explorer', path: outsideDir },
      });
      expect(openOutsideBlocked.statusCode).toBe(403);
    } finally {
      fs.rmSync(outsideDir, { recursive: true, force: true });
    }

    await orchestrator.shutdown();
    await app.close();
    db.close();
  });

  it('handles pasted screenshot attachment end-to-end: saves PNG, passes to adapter, and serves preview', async () => {
    const db = openStudioDatabase(path.join(tempDir, 'attach.sqlite'));
    const repo = new StudioRepository(db);
    let capturedAdapterImages: readonly string[] = [];

    const mockAdapter: AgentRuntimeAdapter = {
      startTurn(input) {
        capturedAdapterImages = input.imageFilePaths;
        input.onEvent({
          kind: 'message',
          visualState: 'done',
          summary: 'Đã đọc ảnh chụp màn hình.',
          detail: `Đã phân tích ảnh ![screenshot](${input.imageFilePaths[0]})`,
        });
        return {
          completion: Promise.resolve({
            finalSummary: 'Đã đọc ảnh chụp màn hình.',
            sessionThreadId: 'conv-attach-1',
          }),
          interrupt: async () => {},
        };
      },
    };

    const orchestrator = new StudioOrchestrator({
      repo,
      defaultWorkspacePath: tempDir,
      adapters: { antigravity: mockAdapter },
    });
    const app = Fastify(STUDIO_FASTIFY_OPTIONS);
    registerHttpRoutes(app, orchestrator);
    await app.ready();

    try {
      const largeBuf = Buffer.alloc(650_000, 0x41);
      const largePngDataUrl = `data:image/png;base64,${largeBuf.toString('base64')}`;

      const createRes = await app.inject({
        method: 'POST',
        url: '/api/tasks',
        payload: {
          workspaceId: orchestrator.getSnapshot().activeWorkspace!.id,
          deskId: 'agy-lead',
          prompt: 'Kiểm tra 2 ảnh kích thước lớn (>1.5MB tổng)',
          imageBase64List: [
            { name: 'cam-1.png', dataUrl: largePngDataUrl },
            { name: 'cam-2.png', dataUrl: largePngDataUrl },
          ],
        },
      });
      expect(createRes.statusCode).toBe(200);
      const createdTask = createRes.json().task;
      expect(createdTask.attachedImages).toHaveLength(2);
      expect(capturedAdapterImages).toHaveLength(2);
      expect(fs.existsSync(capturedAdapterImages[0]!)).toBe(true);
      expect(fs.existsSync(capturedAdapterImages[1]!)).toBe(true);

      await new Promise((r) => setTimeout(r, 60));
      const evRes = await app.inject({
        method: 'GET',
        url: `/api/tasks/${createdTask.id}/events`,
      });
      expect(evRes.statusCode).toBe(200);
      const events = evRes.json().events;
      expect(events[0]?.detail).toContain('Đính kèm 2 ảnh chụp màn hình');

      // Verify saved pasted image is previewable via /api/fs/media
      const previewRes = await app.inject({
        method: 'GET',
        url: `/api/fs/media?path=${encodeURIComponent(capturedAdapterImages[0]!)}`,
      });
      expect(previewRes.statusCode).toBe(200);
      expect(previewRes.headers['content-type']).toBe('image/png');
    } finally {
      await orchestrator.shutdown();
      await app.close();
      db.close();
    }
  });

  it('supports autonomous MCP parallel dispatch and passive zero-polling office_wait_for_desk', async () => {
    const agyDesk = DEFAULT_DESK_DEFINITIONS.find((d) => d.id === 'agy-lead')!;
    const autoPrompt = buildAntigravityPrompt({
      taskId: 't-auto',
      desk: agyDesk,
      prompt: 'Làm trang quản lý đơn hàng + API backend',
      workingDirectory: tempDir,
      isolationMode: 'shared-lock',
      model: null,
      effort: 'high',
      contextCapsule: null,
      imageFilePaths: [],
      resumeSessionId: null,
      autoOrchestrate: true,
      dryRun: false,
      onEvent: () => {},
    });
    expect(autoPrompt).toContain('CHẾ ĐỘ TRƯỞNG NHÓM TỰ ĐIỀU PHỐI — ĐANG BẬT');
    expect(autoPrompt).toContain('KHÔNG gọi tool `ask_question`');

    // Verify task-referenced external document paths (like U:\...docx) are allowed when non-secret
    const externalDoc = path.join(tempDir, 'sub-project', 'Bien ban.docx');
    fs.writeFileSync(externalDoc, 'docx-placeholder', 'utf8');
    const outsideDir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'external-u-drive-'));
    try {
      const outsideDoc = path.join(outsideDir2, '1. Biên bản hội thảo.docx');
      fs.writeFileSync(outsideDoc, 'fake-docx', 'utf8');
      const fileUrlRef = `file:///${outsideDoc.replace(/\\/g, '/').replace(/ /g, '%20')}`;
      const refSet = extractReferencedFilePathsFromTexts([`Xem file [Biên bản](${fileUrlRef})`]);
      expect(refSet.has(outsideDoc.toLowerCase())).toBe(true);
      const allowedExternal = assertSafeLocalFileAccess(outsideDoc, {
        allowedWorkspaceRoots: [],
        activeWorkspacePath: null,
        referencedFileTexts: [`[Biên bản](${fileUrlRef})`],
      });
      expect(allowedExternal).toBe(fs.realpathSync(outsideDoc));
    } finally {
      fs.rmSync(outsideDir2, { recursive: true, force: true });
    }

    const soloPrompt = buildAntigravityPrompt({
      taskId: 't-solo',
      desk: agyDesk,
      prompt: 'Chỉ sửa nhẹ màu nút',
      workingDirectory: tempDir,
      isolationMode: 'shared-lock',
      model: null,
      effort: 'high',
      contextCapsule: null,
      imageFilePaths: [],
      resumeSessionId: null,
      autoOrchestrate: false,
      dryRun: false,
      onEvent: () => {},
    });
    expect(soloPrompt).toContain('CHẾ ĐỘ ĐƠN LẺ — TẮT TỰ ĐIỀU PHỐI');

    const db = openStudioDatabase(path.join(tempDir, 'auto-wait.sqlite'));
    const repo = new StudioRepository(db);
    const mockCodexAdapter: AgentRuntimeAdapter = {
      startTurn(input) {
        const completion = new Promise<{ finalSummary: string; sessionThreadId: string }>((resolve) => {
          setTimeout(() => {
            input.onEvent({
              kind: 'message',
              visualState: 'done',
              summary: 'Đã hoàn tất API đơn hàng + 4 unit tests pass.',
              detail: 'Đã hoàn tất API đơn hàng + 4 unit tests pass.',
            });
            resolve({
              finalSummary: 'Đã hoàn tất API đơn hàng + 4 unit tests pass.',
              sessionThreadId: 'thr-codex-parallel-1',
            });
          }, 140);
        });
        return { completion, interrupt: async () => {} };
      },
    };

    const orchestrator = new StudioOrchestrator({
      repo,
      defaultWorkspacePath: tempDir,
      adapters: { codex: mockCodexAdapter },
    });
    const app = Fastify();
    registerHttpRoutes(app, orchestrator);
    const address = await app.listen({ host: '127.0.0.1', port: 0 });
    const opts = { baseUrl: address, webUrl: 'http://127.0.0.1:5173', ensureAwake: async () => {} };

    try {
      const dispatchRes = await handleMcpJsonRpc(
        {
          jsonrpc: '2.0',
          id: 10,
          method: 'tools/call',
          params: {
            name: 'office_dispatch_codex',
            arguments: {
              deskId: 'codex-logic',
              title: 'API đơn hàng song song',
              prompt: 'Viết API lọc đơn hàng và unit test',
            },
          },
        },
        opts,
      );
      const dispatched = JSON.parse(dispatchRes!.result!.content[0].text);
      expect(dispatched.status).toBe('running');

      const waitRes = await handleMcpJsonRpc(
        {
          jsonrpc: '2.0',
          id: 11,
          method: 'tools/call',
          params: {
            name: 'office_wait_for_desk',
            arguments: { taskId: dispatched.taskId, timeoutSec: 10 },
          },
        },
        opts,
      );
      const waited = JSON.parse(waitRes!.result!.content[0].text);
      expect(waited.timedOut).toBe(false);
      expect(waited.status).toBe('completed');
      expect(waited.finalSummary).toContain('Đã hoàn tất API đơn hàng');
    } finally {
      await orchestrator.shutdown();
      await app.close();
      db.close();
    }
  });

  it('serves production static dist assets and blocks traversal paths while keeping /api 404 clean', async () => {
    const distDir = path.join(tempDir, 'mock-dist');
    fs.mkdirSync(path.join(distDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><title>Studio</title>', 'utf8');
    fs.writeFileSync(path.join(distDir, 'logo.svg'), '<svg></svg>', 'utf8');

    const app = Fastify();
    const enabled = registerStaticWebAssets(app, distDir);
    expect(enabled).toBe(true);
    await app.ready();

    try {
      const homeRes = await app.inject({ method: 'GET', url: '/' });
      expect(homeRes.statusCode).toBe(200);
      expect(homeRes.headers['content-type']).toContain('text/html');
      expect(homeRes.body).toContain('<title>Studio</title>');

      const svgRes = await app.inject({ method: 'GET', url: '/logo.svg' });
      expect(svgRes.statusCode).toBe(200);
      expect(svgRes.headers['content-type']).toContain('image/svg+xml');

      const api404 = await app.inject({ method: 'GET', url: '/api/non-existent' });
      expect(api404.statusCode).toBe(404);

      const trav404 = await app.inject({ method: 'GET', url: '/../package.json' });
      expect(trav404.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('auto-exits server only after last WebSocket client closes past grace period', async () => {
    let disabledExits = 0;
    const disabledCtrl = new AutoExitController({
      enabled: false,
      graceMs: 30,
      initialConnectTimeoutMs: 40,
      onExit: () => {
        disabledExits += 1;
      },
    });
    disabledCtrl.handleClientCountChanged(1);
    disabledCtrl.handleClientCountChanged(0);
    await new Promise((r) => setTimeout(r, 70));
    expect(disabledExits).toBe(0);
    disabledCtrl.dispose();

    let exits = 0;
    const ctrl = new AutoExitController({
      enabled: true,
      graceMs: 80,
      initialConnectTimeoutMs: 500,
      onExit: () => {
        exits += 1;
      },
    });
    // Simulate F5 refresh: disconnect -> reconnect inside graceMs
    ctrl.handleClientCountChanged(1);
    ctrl.handleClientCountChanged(0);
    await new Promise((r) => setTimeout(r, 30));
    ctrl.handleClientCountChanged(1);
    await new Promise((r) => setTimeout(r, 90));
    expect(exits).toBe(0);

    // Simulate closing the app window permanently
    ctrl.handleClientCountChanged(0);
    await new Promise((r) => setTimeout(r, 120));
    expect(exits).toBe(1);
    ctrl.dispose();
  });
});
