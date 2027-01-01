import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AgentRuntimeAdapter } from '../src/adapters/runtimeAdapter.ts';
import { openStudioDatabase } from '../src/persistence/database.ts';
import { StudioRepository } from '../src/persistence/studioRepository.ts';
import { StudioOrchestrator } from '../src/application/studioOrchestrator.ts';
import { registerHttpRoutes } from '../src/transport/httpRoutes.ts';
import { handleMcpJsonRpc } from '../../../packages/mcp-bridge/src/tools.mjs';
import {
  parseMarkdownBlocks,
  parseTableAlignments,
  splitTableRowCells,
} from '../../web/src/components/markdownParser.ts';
import {
  extractStandaloneArtifacts,
  stripFileAnchorAndDecode,
} from '../../web/src/components/MediaPreviewStrip.tsx';
import {
  extractReferencedFilePathsFromTexts,
  resolveCandidateLocalPath,
} from '../src/process/localFileGateway.ts';

describe('Markdown GFM table & block parser', () => {
  it('parses GFM tables with alignments, <br>, italics, and escaped/code pipes', () => {
    const sample = [
      '### 1. Tổng hợp nhanh 2 dự án nguồn',
      '| Dự án nguồn | Tinh hoa (`ADOPT`) | Chú ý (`a | b`) |',
      '| :--- | :---: | ---: |',
      '| **GiamSatAnNinh** *(OfficeGuard AI)* | • **ADOPT** FastAPI<br>• **ADOPT** React 19 | `GET /a\\|b` \\| OK |',
      '| **Canh_Bao_Chay_Zalo** | • **REFERENCE** Outbox | 99% |',
      '',
      '> Ghi chú kiểm thử',
      '---',
      '- Mục cuối',
    ].join('\n');

    const blocks = parseMarkdownBlocks(sample);
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'table', 'blockquote', 'hr', 'ul']);

    const table = blocks[1];
    expect(table?.type).toBe('table');
    if (table?.type === 'table') {
      expect(table.headers).toEqual(['Dự án nguồn', 'Tinh hoa (`ADOPT`)', 'Chú ý (`a | b`)']);
      expect(table.alignments).toEqual(['left', 'center', 'right']);
      expect(table.rows).toHaveLength(2);
      expect(table.rows[0]?.[0]).toBe('**GiamSatAnNinh** *(OfficeGuard AI)*');
      expect(table.rows[0]?.[1]).toContain('<br>');
      expect(table.rows[0]?.[2]).toBe('`GET /a|b` | OK');
      expect(table.rows[1]?.[2]).toBe('99%');
    }

    expect(parseTableAlignments('| :--- | :---: | ---: |')).toEqual(['left', 'center', 'right']);
    expect(splitTableRowCells('| `x|y` | a\\|b | c |')).toEqual(['`x|y`', 'a|b', 'c']);
  });

  it('does not confuse normal piped text without separator row as a table', () => {
    const blocks = parseMarkdownBlocks('A | B\nDòng bình thường');
    expect(blocks).toEqual([{ type: 'paragraph', lines: ['A | B', 'Dòng bình thường'] }]);
  });

  it('supports unencoded spaces in local file:/// links, media paths, and task references', () => {
    const mdSample = [
      'Mở [guide.md](file:///D:/Projects/My Folder/docs/guide.md) để xem.',
      'Ảnh [preview.png](file:///D:/Projects/My Folder/assets/preview.png) và video [demo.mp4](<file:///D:/Projects/My Folder/demo.mp4>).',
    ].join('\n');

    expect(stripFileAnchorAndDecode('<file:///D:/Projects/My Folder/docs/guide.md#L10-L20>')).toBe(
      'D:\\Projects\\My Folder\\docs\\guide.md',
    );

    const artifacts = extractStandaloneArtifacts(mdSample, new Set());
    expect(artifacts.map((a) => ({ kind: a.kind, path: a.path }))).toEqual([
      { kind: 'image', path: 'D:\\Projects\\My Folder\\assets\\preview.png' },
      { kind: 'video', path: 'D:\\Projects\\My Folder\\demo.mp4' },
    ]);

    expect(resolveCandidateLocalPath('file:///D:/Projects/My Folder/docs/guide.md')).toBe(
      'D:\\Projects\\My Folder\\docs\\guide.md',
    );
    expect(stripFileAnchorAndDecode('/D:/1.PROJECT/GiamSatRaVao/backend/app/main.py:69')).toBe(
      'D:\\1.PROJECT\\GiamSatRaVao\\backend\\app\\main.py',
    );
    expect(resolveCandidateLocalPath('/D:/1.PROJECT/GiamSatRaVao/backend/app/main.py:69:12')).toBe(
      'D:\\1.PROJECT\\GiamSatRaVao\\backend\\app\\main.py',
    );
    const compactTable = parseMarkdownBlocks('| Vị trí | Trách nhiệm |\n|---|---|\n| `main.py` | FastAPI |');
    expect(compactTable[0]?.type).toBe('table');
    const refs = extractReferencedFilePathsFromTexts([mdSample]);
    expect(refs.has('d:\\projects\\my folder\\docs\\guide.md')).toBe(true);
    expect(refs.has('d:\\projects\\my folder\\assets\\preview.png')).toBe(true);
  });
});

describe('MCP office_wait_for_desk timeout cap', () => {
  let tempDir = '';

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-studio-mcp-wait-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('caps wait timeout safely under Antigravity 180s MCP limit and returns friendly running note', async () => {
    const db = openStudioDatabase(path.join(tempDir, 'mcp-wait.sqlite'));
    const repo = new StudioRepository(db);
    let releaseTask!: () => void;

    const mockCodexAdapter: AgentRuntimeAdapter = {
      startTurn() {
        const completion = new Promise<{ finalSummary: string; sessionThreadId: string }>(
          (resolve) => {
            releaseTask = () =>
              resolve({
                finalSummary: 'Done later',
                sessionThreadId: 'thr-slow-1',
              });
          },
        );
        return { completion, interrupt: async () => releaseTask?.() };
      },
    };

    const orchestrator = new StudioOrchestrator({
      repo,
      defaultWorkspacePath: tempDir,
      adapters: { codex: mockCodexAdapter },
    });
    const app = Fastify();
    registerHttpRoutes(app, orchestrator);

    let capturedWaitQueryMs: number | null = null;
    app.addHook('onRequest', async (req) => {
      if (req.url.includes('/wait')) {
        const match = /timeoutMs=(\d+)/.exec(req.url);
        if (match) {
          capturedWaitQueryMs = Number(match[1]);
        }
      }
    });

    const address = await app.listen({ host: '127.0.0.1', port: 0 });
    const opts = { baseUrl: address, webUrl: 'http://127.0.0.1:5173', ensureAwake: async () => {} };

    try {
      const dispatchRes = await handleMcpJsonRpc(
        {
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: {
            name: 'office_dispatch_codex',
            arguments: { deskId: 'codex-logic', prompt: 'Slow task' },
          },
        },
        opts,
      );
      const dispatched = JSON.parse(dispatchRes!.result!.content[0].text);

      // 1. Wait 1s on a still-running task -> returns timedOut=true + helpful continuation note
      const waitShort = await handleMcpJsonRpc(
        {
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: {
            name: 'office_wait_for_desk',
            arguments: { taskId: dispatched.taskId, timeoutSec: 1 },
          },
        },
        opts,
      );
      const shortBody = JSON.parse(waitShort!.result!.content[0].text);
      expect(capturedWaitQueryMs).toBe(1000);
      expect(shortBody.timedOut).toBe(true);
      expect(shortBody.status).toBe('running');
      expect(shortBody.note).toContain('TỰ ĐỘNG ĐÁNH THỨC');

      // 2. Typo'd/hallucinated taskId with valid deskId must seamlessly fall back to real desk task
      setTimeout(() => releaseTask?.(), 80);
      const waitFallback = await handleMcpJsonRpc(
        {
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: {
            name: 'office_wait_for_desk',
            arguments: {
              deskId: 'codex-logic',
              taskId: '0b01b72e-typo-hallucinated-uuid',
              timeoutSec: 300,
            },
          },
        },
        opts,
      );
      const cappedBody = JSON.parse(waitFallback!.result!.content[0].text);
      expect(capturedWaitQueryMs).toBe(150_000);
      expect(cappedBody.timedOut).toBe(false);
      expect(cappedBody.taskId).toBe(dispatched.taskId);
      expect(cappedBody.status).toBe('completed');
    } finally {
      releaseTask?.();
      await orchestrator.shutdown();
      await app.close();
      db.close();
    }
  });
});
