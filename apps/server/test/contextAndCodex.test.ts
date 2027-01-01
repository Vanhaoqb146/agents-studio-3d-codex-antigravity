import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_DESK_DEFINITIONS } from '@agent-studio/shared';
import { buildCodexArgs } from '../src/adapters/codexAdapter.ts';
import { parseAntigravityStreamLine } from '../src/adapters/antigravityStreamParser.ts';
import type { AgentRuntimeAdapter } from '../src/adapters/runtimeAdapter.ts';
import {
  buildAntigravityArgs,
  buildAntigravityStdinJsonLine,
} from '../src/adapters/antigravityAdapter.ts';
import {
  parseAgyModelsTsv,
  readLocalModelCatalog,
} from '../src/codex/modelCatalogService.ts';
import { SharedContextService } from '../src/context/sharedContextService.ts';
import { openStudioDatabase } from '../src/persistence/database.ts';
import { StudioRepository } from '../src/persistence/studioRepository.ts';
import { StudioOrchestrator } from '../src/application/studioOrchestrator.ts';
import { registerHttpRoutes } from '../src/transport/httpRoutes.ts';
import { handleMcpJsonRpc } from '../../../packages/mcp-bridge/src/tools.mjs';
import { mergeAntigravityMcpConfig } from '../../../scripts/setup-mcp.mjs';

describe('SharedContextService & ZoneLockGuard', () => {
  let tempDir = '';

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-studio-ctx-'));
    fs.writeFileSync(
      path.join(tempDir, 'package.json'),
      JSON.stringify({ name: 'sample-app', scripts: { dev: 'vite', test: 'vitest' } }),
      'utf8',
    );
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('generates compact 3-layer capsule and detects cross-desk zone violations', () => {
    const svc = new SharedContextService();
    svc.publishUpdate(tempDir, 'agy-lead', {
      summary: 'Đang dựng UI giỏ hàng',
      apiContracts: 'POST /api/cart -> { total: number }',
      lockedPaths: ['apps/web/src/components', 'apps/web/src/App.tsx'],
    });

    const capsule = svc.buildCompactContextCapsule(tempDir, 'codex-logic');
    expect(capsule).toContain('[SHARED PROJECT MAP]');
    expect(capsule).toContain('POST /api/cart');
    expect(capsule).toContain('agy-lead OWNS (DO NOT EDIT)');

    // Codex touching a file inside Antigravity's locked UI directory must trigger violation
    expect(svc.checkZoneViolation(tempDir, 'codex-logic', 'apps/web/src/components/Cart.tsx')).toBe(
      'agy-lead',
    );
    // Antigravity touching its own locked directory is permitted
    expect(
      svc.checkZoneViolation(tempDir, 'agy-lead', 'apps/web/src/components/Cart.tsx'),
    ).toBeNull();
    // Codex touching backend file outside locked zone is permitted
    expect(svc.checkZoneViolation(tempDir, 'codex-logic', 'apps/server/src/cart.ts')).toBeNull();

    // Unlocking clears violations
    svc.unlockDeskZone(tempDir, 'agy-lead');
    expect(
      svc.checkZoneViolation(tempDir, 'codex-logic', 'apps/web/src/components/Cart.tsx'),
    ).toBeNull();
  });

  it('auto-refreshes empty/stale project map and detects multi-folder stacks', () => {
    const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-studio-empty-'));
    try {
      const svc = new SharedContextService();
      const first = svc.readSnapshot(emptyDir);
      expect(first.projectMap).toContain('## Structure (depth 2)');
      expect(first.projectMap).toContain('đang trống');

      // Add multi-stack subdirectories after initialization
      fs.mkdirSync(path.join(emptyDir, 'frontend'), { recursive: true });
      fs.writeFileSync(
        path.join(emptyDir, 'frontend', 'package.json'),
        JSON.stringify({ name: 'web-ui' }),
        'utf8',
      );
      fs.mkdirSync(path.join(emptyDir, 'backend'), { recursive: true });
      fs.writeFileSync(path.join(emptyDir, 'backend', 'requirements.txt'), 'fastapi\n', 'utf8');

      // readSnapshot automatically refreshes the empty structure map
      const refreshed = svc.readSnapshot(emptyDir);
      expect(refreshed.projectMap).toContain('frontend/');
      expect(refreshed.projectMap).toContain('backend/');
      expect(refreshed.projectMap).toContain('Python');
      expect(refreshed.stats?.mapAutoManaged).toBe(true);

      // Manual override persists until refreshProjectMap is called
      svc.publishUpdate(emptyDir, 'agy-lead', {
        summary: 'Custom map',
        projectMap: '# Custom Map\n- manually pinned',
      });
      const manual = svc.readSnapshot(emptyDir);
      expect(manual.projectMap).toContain('manually pinned');
      expect(manual.stats?.mapAutoManaged).toBe(false);

      const resetAuto = svc.refreshProjectMap(emptyDir);
      expect(resetAuto.projectMap).toContain('frontend/');
      expect(resetAuto.stats?.mapAutoManaged).toBe(true);
    } finally {
      fs.rmSync(emptyDir, { recursive: true, force: true });
    }
  });

  it('uses priority dynamic budget preserving contracts up to 3200 chars and warns when truncated', () => {
    const svc = new SharedContextService();
    const midContract = `POST /api/items\n${'x'.repeat(2400)}\nEND_OF_2400`;
    svc.publishUpdate(tempDir, 'agy-lead', {
      summary: 'Chốt contract 2400 ký tự',
      apiContracts: midContract,
    });

    const snapMid = svc.readSnapshot(tempDir);
    expect(snapMid.stats?.contractsTruncated).toBe(false);
    const capsuleMid = svc.buildCompactContextCapsule(tempDir, 'codex-logic');
    expect(capsuleMid).toContain('END_OF_2400');

    const longContract = `START\n${'y'.repeat(3600)}\nEND_OF_LONG`;
    svc.publishUpdate(tempDir, 'agy-lead', {
      summary: 'Chốt contract dài',
      apiContracts: longContract,
    });
    const snapLong = svc.readSnapshot(tempDir);
    expect(snapLong.stats?.contractsTruncated).toBe(true);
    const capsuleLong = svc.buildCompactContextCapsule(tempDir, 'codex-logic');
    expect(capsuleLong).toContain('.agent-studio/context/active-contracts.md');
    expect(capsuleLong).not.toContain('END_OF_LONG');
  });

  it('keeps codex handoffs visible even after multiple agy-lead handoffs and skips duplicate capsules', () => {
    const svc = new SharedContextService();
    svc.publishUpdate(tempDir, 'codex-logic', {
      summary: 'Đã hoàn thành backend API site-maps',
      touchedFiles: ['backend/routes/site_maps.py'],
    });
    svc.publishUpdate(tempDir, 'agy-lead', { summary: 'Agy note 1' });
    svc.publishUpdate(tempDir, 'agy-lead', { summary: 'Agy note 2' });
    svc.publishUpdate(tempDir, 'agy-lead', { summary: 'Agy note 3' });

    const capsule = svc.buildCompactContextCapsule(tempDir, 'codex-qa');
    expect(capsule).toContain('[codex-logic] Đã hoàn thành backend API site-maps');
    expect(capsule).toContain('[agy-lead] Agy note 3');

    // Duplicate summary from same desk inside dedupe window is ignored
    const beforeCount = svc.readSnapshot(tempDir).recentHandoffs.length;
    svc.publishUpdate(tempDir, 'agy-lead', { summary: 'Agy note 3' });
    expect(svc.readSnapshot(tempDir).recentHandoffs.length).toBe(beforeCount);

    // Anti-duplicate delta capsule fingerprinting per thread
    const firstTurn = svc.buildCapsuleForTurn(tempDir, 'codex-logic', 'thr-1');
    expect(firstTurn).toBeTruthy();
    const secondUnchanged = svc.buildCapsuleForTurn(tempDir, 'codex-logic', 'thr-1');
    expect(secondUnchanged).toBeNull();

    svc.publishUpdate(tempDir, 'agy-lead', {
      summary: 'Cập nhật contract mới',
      apiContracts: 'GET /api/v2/health -> { ok: true }',
    });
    const steered = svc.buildCapsuleForTurn(tempDir, 'codex-logic', 'thr-1', { isSteer: true });
    expect(steered).toContain('[SHARED CONTEXT UPDATED');
    expect(steered).toContain('GET /api/v2/health');
  });
});

describe('Codex CLI Args & Model Catalog', () => {
  it('builds valid exec args vs resume args without passing -C or -s to resume', () => {
    const logicDesk = DEFAULT_DESK_DEFINITIONS.find((d) => d.id === 'codex-logic')!;

    const freshArgs = buildCodexArgs({
      taskId: 't1',
      desk: logicDesk,
      prompt: 'Fix pricing',
      workingDirectory: 'D:\\repo',
      isolationMode: 'shared-lock',
      model: 'gpt-6.1-terra',
      effort: 'high',
      contextCapsule: null,
      imageFilePaths: ['D:\\repo\\.agent-studio\\attachments\\1.png'],
      resumeSessionId: null,
      dryRun: false,
      onEvent: () => {},
    });

    expect(freshArgs).toContain('-C');
    expect(freshArgs).toContain('-s');
    expect(freshArgs).toContain('-m');
    expect(freshArgs).toContain('gpt-6.1-terra');
    expect(freshArgs).toContain('-i');

    const resumeArgs = buildCodexArgs({
      taskId: 't1',
      desk: logicDesk,
      prompt: 'Steer now',
      workingDirectory: 'D:\\repo',
      isolationMode: 'direct-readonly',
      model: 'gpt-6.1-sol',
      effort: 'medium',
      contextCapsule: null,
      imageFilePaths: [],
      resumeSessionId: 'thr_existing_123',
      dryRun: false,
      onEvent: () => {},
    });

    expect(resumeArgs[0]).toBe('exec');
    expect(resumeArgs[1]).toBe('resume');
    expect(resumeArgs).not.toContain('-C');
    expect(resumeArgs).not.toContain('-s');
    expect(resumeArgs).toContain('sandbox_mode="read-only"');
    expect(resumeArgs).toContain('thr_existing_123');
  });

  it('reads model defaults and model list from a Codex config directory', () => {
    const mockCodex = fs.mkdtempSync(path.join(os.tmpdir(), 'mock-codex-home-'));
    try {
      fs.writeFileSync(
        path.join(mockCodex, 'config.toml'),
        'model = "gpt-6.1-sol"\nmodel_reasoning_effort = "high"\n[windows]\nsandbox = "unelevated"\n',
        'utf8',
      );
      fs.writeFileSync(
        path.join(mockCodex, 'models_cache.json'),
        JSON.stringify({
          models: [
            { slug: 'gpt-6.1-sol', display_name: 'GPT-6.1-Sol' },
            { slug: 'codex-auto-review', display_name: 'Codex Auto Review' },
          ],
        }),
        'utf8',
      );

      const catalog = readLocalModelCatalog(mockCodex, { skipLiveAgyProbe: true });
      expect(catalog.defaultCodexModel).toBe('gpt-6.1-sol');
      expect(catalog.defaultCodexEffort).toBe('high');
      expect(catalog.codexModels).toHaveLength(2);
    } finally {
      fs.rmSync(mockCodex, { recursive: true, force: true });
    }
  });

  it('builds official agy CLI stream-json args and stdin payload with screenshot paths', () => {
    const agyDesk = DEFAULT_DESK_DEFINITIONS.find((d) => d.id === 'agy-lead')!;

    const editArgs = buildAntigravityArgs({
      taskId: 't-agy-1',
      desk: agyDesk,
      prompt: 'Tạo thanh điều hướng mới',
      workingDirectory: 'D:\\repo',
      isolationMode: 'shared-lock',
      model: 'gemini-4-carbon-high',
      effort: 'high',
      contextCapsule: null,
      imageFilePaths: ['D:\\repo\\.agent-studio\\attachments\\ui.png'],
      resumeSessionId: 'conv-existing-99',
      dryRun: false,
      onEvent: () => {},
    });

    expect(editArgs).toEqual([
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
      '--dangerously-skip-permissions',
      '--model',
      'gemini-4-carbon-high',
      '--conversation',
      'conv-existing-99',
    ]);
    // Must not pass --effort when slug already encodes -high
    expect(editArgs).not.toContain('--effort');

    // Must not pass --effort for Orchestrator models (agy rejects --effort on them)
    for (const orchSlug of ['gemini-pro-orchestrator-neon', 'gemini-pro-orchestrator']) {
      const orchArgs = buildAntigravityArgs({
        taskId: 't-agy-orch',
        desk: agyDesk,
        prompt: 'Điều phối dự án',
        workingDirectory: 'D:\\repo',
        isolationMode: 'shared-lock',
        model: orchSlug,
        effort: 'high',
        contextCapsule: null,
        imageFilePaths: [],
        resumeSessionId: null,
        dryRun: false,
        onEvent: () => {},
      });
      expect(orchArgs).toContain('--model');
      expect(orchArgs).toContain(orchSlug);
      expect(orchArgs).not.toContain('--effort');
    }

    const editOnlyArgs = buildAntigravityArgs({
      taskId: 't-agy-edit-only',
      desk: agyDesk,
      prompt: 'Chỉ sửa file không chạy lệnh',
      workingDirectory: 'D:\\repo',
      isolationMode: 'shared-lock',
      model: null,
      effort: 'high',
      contextCapsule: null,
      imageFilePaths: [],
      resumeSessionId: null,
      fullApproval: false,
      dryRun: false,
      onEvent: () => {},
    });
    expect(editOnlyArgs).toContain('--mode');
    expect(editOnlyArgs).toContain('accept-edits');
    expect(editOnlyArgs).not.toContain('--dangerously-skip-permissions');

    const readonlyArgs = buildAntigravityArgs({
      taskId: 't-agy-2',
      desk: agyDesk,
      prompt: 'Kiểm tra bố cục',
      workingDirectory: 'D:\\repo',
      isolationMode: 'direct-readonly',
      model: null,
      effort: 'medium',
      contextCapsule: null,
      imageFilePaths: [],
      resumeSessionId: null,
      fullApproval: true,
      dryRun: false,
      onEvent: () => {},
    });
    expect(readonlyArgs).toContain('--mode');
    expect(readonlyArgs).toContain('plan');
    expect(readonlyArgs).not.toContain('--dangerously-skip-permissions');
    expect(readonlyArgs).toContain('--effort');
    expect(readonlyArgs).toContain('medium');
    expect(readonlyArgs).not.toContain('--model');

    const stdinLine = buildAntigravityStdinJsonLine({
      taskId: 't-agy-1',
      desk: agyDesk,
      prompt: 'Sửa màu nút theo ảnh',
      workingDirectory: 'D:\\repo',
      isolationMode: 'shared-lock',
      model: 'gemini-4-carbon-high',
      effort: 'high',
      contextCapsule: '[SHARED PROJECT MAP]',
      imageFilePaths: ['D:\\repo\\.agent-studio\\attachments\\ui.png'],
      resumeSessionId: null,
      dryRun: false,
      onEvent: () => {},
    });
    expect(stdinLine.endsWith('\n')).toBe(true);
    const parsed = JSON.parse(stdinLine.trim()) as {
      event: string;
      message: { content: string };
    };
    expect(parsed.event).toBe('user');
    expect(parsed.message.content).toContain('D:\\repo\\.agent-studio\\attachments\\ui.png');
    expect(parsed.message.content).toContain('read_file');
    expect(parsed.message.content).toContain('[SHARED PROJECT MAP]');
  });

  it('parses agy models TSV output and prepends default App account option', () => {
    const tsv = [
      'gemini-4-carbon-high\tGemini 4 Carbon (High)',
      'claude-sonnet-5-5-high\tClaude Sonnet 5.5 (High)',
      'gemini-4-carbon-high\tDuplicate Should Be Ignored',
    ].join('\n');

    const models = parseAgyModelsTsv(tsv);
    expect(models).toHaveLength(3);
    expect(models[0]?.slug).toBe('');
    expect(models[1]).toEqual({
      slug: 'gemini-4-carbon-high',
      displayName: 'Gemini 4 Carbon (High)',
      engine: 'antigravity',
    });
    expect(models[2]?.slug).toBe('claude-sonnet-5-5-high');
  });
});

describe('MCP Bridge JSON-RPC & Non-Destructive Setup Script', () => {
  let tempDir = '';

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-studio-mcp-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('serves initialize, tools/list, and tools/call against live Fastify server', async () => {
    const db = openStudioDatabase(path.join(tempDir, 'mcp.sqlite'));
    const repo = new StudioRepository(db);
    const orchestrator = new StudioOrchestrator({ repo, defaultWorkspacePath: tempDir });
    const app = Fastify();
    registerHttpRoutes(app, orchestrator);
    const address = await app.listen({ host: '127.0.0.1', port: 0 });

    const opts = {
      baseUrl: address,
      webUrl: 'http://127.0.0.1:5173',
      ensureAwake: async () => {},
    };

    try {
      const initRes = await handleMcpJsonRpc({ jsonrpc: '2.0', id: 1, method: 'initialize' }, opts);
      expect(initRes?.result?.serverInfo?.name).toBe('agent-studio-office');

      const listRes = await handleMcpJsonRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, opts);
      expect(listRes?.result?.tools).toHaveLength(6);

      const pubRes = await handleMcpJsonRpc(
        {
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: {
            name: 'office_publish_context',
            arguments: {
              summary: 'UI Header updated',
              lockedPaths: ['apps/web/src/components/Header.tsx'],
            },
          },
        },
        opts,
      );
      expect(pubRes?.result?.isError).toBeUndefined();

      const statusRes = await handleMcpJsonRpc(
        {
          jsonrpc: '2.0',
          id: 4,
          method: 'tools/call',
          params: { name: 'office_get_desk_status', arguments: {} },
        },
        opts,
      );
      const parsed = JSON.parse(statusRes!.result!.content[0].text);
      expect(parsed.desks).toHaveLength(3);
      expect(parsed.recentHandoffs[0].summary).toContain('UI Header updated');
    } finally {
      await orchestrator.shutdown();
      await app.close();
      db.close();
    }
  });

  it('preserves existing autodesk-fusion-mcp and creates .bak backup during setup', () => {
    const cfgPath = path.join(tempDir, 'mcp_config.json');
    fs.writeFileSync(
      cfgPath,
      JSON.stringify({
        mcpServers: {
          'autodesk-fusion-mcp': { command: 'python', args: ['fusion.py'] },
        },
      }),
      'utf8',
    );

    const merged = mergeAntigravityMcpConfig(cfgPath, 'D:\\fake\\bridge.mjs');
    expect(fs.existsSync(`${cfgPath}.bak`)).toBe(true);
    expect(merged.mcpServers['autodesk-fusion-mcp']).toBeDefined();
    expect(merged.mcpServers['agent-studio-office'].args[0]).toBe('D:\\fake\\bridge.mjs');
  });

  it('coalesces streamed tool updates, token deltas, and final result into 4 clean events', async () => {
    const db = openStudioDatabase(path.join(tempDir, 'stream-coalesce.sqlite'));
    const repo = new StudioRepository(db);

    const mockAgyAdapter: AgentRuntimeAdapter = {
      startTurn(input) {
        const lines = [
          JSON.stringify({ event: 'init', conversation_id: 'conv-stream-1', init: { model: 'gemini-4-carbon-high' } }),
          JSON.stringify({
            event: 'step_update',
            step_update: {
              conversation_id: 'conv-stream-1',
              step_index: 1,
              state: 'ACTIVE',
              step_type: 'tool',
              tool_name: 'read_file',
              tool_info: { name: 'read_file', parameters: { Path: 'README.md' } },
            },
          }),
          JSON.stringify({
            event: 'step_update',
            step_update: {
              conversation_id: 'conv-stream-1',
              step_index: 1,
              state: 'DONE',
              step_type: 'tool',
              tool_name: 'read_file',
              tool_info: { name: 'read_file', parameters: { Path: 'README.md' }, output: '10 lines' },
            },
          }),
          JSON.stringify({
            event: 'step_update',
            step_update: {
              conversation_id: 'conv-stream-1',
              step_index: 2,
              state: 'ACTIVE',
              step_type: 'agent_response',
              text_delta: 'Xin ',
            },
          }),
          JSON.stringify({
            event: 'step_update',
            step_update: {
              conversation_id: 'conv-stream-1',
              step_index: 2,
              state: 'ACTIVE',
              step_type: 'agent_response',
              text_delta: 'chào ',
            },
          }),
          JSON.stringify({
            event: 'step_update',
            step_update: {
              conversation_id: 'conv-stream-1',
              step_index: 2,
              state: 'ACTIVE',
              step_type: 'agent_response',
              text_delta: '\n\n',
            },
          }),
          JSON.stringify({
            event: 'step_update',
            step_update: {
              conversation_id: 'conv-stream-1',
              step_index: 2,
              state: 'DONE',
              step_type: 'agent_response',
              text_delta: '**Anh**!',
            },
          }),
          JSON.stringify({
            event: 'result',
            result: {
              conversation_id: 'conv-stream-1',
              status: 'SUCCESS',
              response: 'Xin chào \n\n**Anh**!',
            },
          }),
        ];

        const completion = (async () => {
          for (const line of lines) {
            const parsed = parseAntigravityStreamLine(line);
            if (parsed) {
              input.onEvent(parsed);
            }
          }
          return {
            finalSummary: 'Xin chào \n\n**Anh**!',
            sessionThreadId: 'conv-stream-1',
          };
        })();

        return {
          completion,
          interrupt: async () => {},
        };
      },
    };

    const orchestrator = new StudioOrchestrator({
      repo,
      defaultWorkspacePath: tempDir,
      adapters: { antigravity: mockAgyAdapter },
    });

    try {
      const ws = orchestrator.getSnapshot().activeWorkspace!;
      const task = orchestrator.createAndStartTask({
        workspaceId: ws.id,
        deskId: 'agy-lead',
        prompt: 'Kiểm tra nhanh README giúp anh',
      });

      await new Promise((resolve) => setTimeout(resolve, 120));
      const events = orchestrator.listTaskEvents(task.id);
      expect(events).toHaveLength(4);
      expect(events[0]?.kind).toBe('system');
      expect(events[0]?.detail).toContain('Kiểm tra nhanh README');
      expect(events[1]?.kind).toBe('status');
      expect(events[2]?.kind).toBe('read');
      expect(events[2]?.summary).toContain('Đã đọc/tra cứu qua read_file');
      expect(events[2]?.detail).toContain('10 lines');
      expect(events[3]?.kind).toBe('message');
      expect(events[3]?.visualState).toBe('done');
      expect(events[3]?.detail).toBe('Xin chào \n\n**Anh**!');
    } finally {
      await orchestrator.shutdown();
      db.close();
    }
  });
});
