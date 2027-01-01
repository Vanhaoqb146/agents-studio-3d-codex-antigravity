import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentRuntimeAdapter } from '../src/adapters/runtimeAdapter.ts';
import { openStudioDatabase } from '../src/persistence/database.ts';
import { StudioRepository } from '../src/persistence/studioRepository.ts';
import { StudioOrchestrator } from '../src/application/studioOrchestrator.ts';
import { registerHttpRoutes } from '../src/transport/httpRoutes.ts';
import {
  parseAgyUsageJson,
  readCodexQuotaFromSessions,
} from '../src/usage/quotaUsageService.ts';
import { handleMcpJsonRpc } from '../../../packages/mcp-bridge/src/tools.mjs';

describe('Quota Usage Parsers (Antigravity + Codex)', () => {
  let tempDir = '';

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-studio-quota-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('parses Antigravity agy usage --json groups and Codex session rate_limits', () => {
    const sampleAgyJson = JSON.stringify({
      status: 'SUCCESS',
      command: {
        name: 'usage',
        data: {
          groups: [
            {
              name: 'Gemini Models',
              buckets: [
                {
                  id: 'gemini-weekly',
                  name: 'Weekly Limit Remaining',
                  window: 'weekly',
                  remaining_fraction: 0.684,
                  reset_time: '2027-01-01T10:31:42Z',
                },
                {
                  id: 'gemini-5h',
                  name: 'Five Hour Limit Remaining',
                  window: '5h',
                  remaining_fraction: 0.224,
                  reset_time: '2026-12-30T05:32:09Z',
                },
              ],
            },
            {
              name: 'Claude and GPT models',
              buckets: [
                {
                  id: '3p-5h',
                  name: 'Five Hour Limit Remaining',
                  window: '5h',
                  remaining_fraction: 1,
                },
              ],
            },
          ],
        },
      },
    });

    const agySummary = parseAgyUsageJson(sampleAgyJson);
    expect(agySummary.available).toBe(true);
    expect(agySummary.groups).toHaveLength(2);
    expect(agySummary.groups[0]?.buckets[0]?.remainingPercent).toBe(68);
    expect(agySummary.groups[0]?.buckets[1]?.remainingPercent).toBe(22);
    expect(agySummary.groups[1]?.buckets[0]?.remainingPercent).toBe(100);

    const sessionsDir = path.join(tempDir, 'sessions', '2026', '12', '30');
    fs.mkdirSync(sessionsDir, { recursive: true });
    const rolloutFile = path.join(
      sessionsDir,
      'rollout-2026-12-30-01a2c4eb-ff40-7d90-a36f-9e1cdf5ea930.jsonl',
    );
    fs.writeFileSync(
      rolloutFile,
      [
        JSON.stringify({ timestamp: '2026-12-30T03:00:00Z', type: 'session_meta', payload: {} }),
        JSON.stringify({
          timestamp: '2026-12-30T03:08:50Z',
          type: 'event_msg',
          payload: {
            type: 'token_count',
            info: {
              last_token_usage: { total_tokens: 90887 },
              model_context_window: 475000,
            },
            rate_limits: {
              plan_type: 'plus',
              primary: { used_percent: 10.0, window_minutes: 300, resets_at: 2000000000 },
              secondary: { used_percent: 2.0, window_minutes: 10080, resets_at: 2000600000 },
            },
          },
        }),
      ].join('\n'),
      'utf8',
    );

    const codexSummary = readCodexQuotaFromSessions(tempDir);
    expect(codexSummary.available).toBe(true);
    expect(codexSummary.planType).toBe('plus');
    expect(codexSummary.primaryRemainingPercent).toBe(90);
    expect(codexSummary.secondaryRemainingPercent).toBe(98);
    expect(codexSummary.lastContextUsedTokens).toBe(90887);
    expect(codexSummary.contextWindowTokens).toBe(475000);
    expect(codexSummary.sourceSessionId).toBe('01a2c4eb-ff40-7d90-a36f-9e1cdf5ea930');
    expect(codexSummary.staleAfterReset).toBe(false);
  });
});

describe('Multi-Project Parallel Execution, False-Error Fix, and Zero-Token Auto-Wake', () => {
  let tempDir = '';

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-studio-multi-'));
    fs.mkdirSync(path.join(tempDir, 'project-a'), { recursive: true });
    fs.mkdirSync(path.join(tempDir, 'project-b'), { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('runs the same desk across multiple projects in parallel and keeps mid-turn failed command from marking desk error', async () => {
    const db = openStudioDatabase(path.join(tempDir, 'multi.sqlite'));
    const repo = new StudioRepository(db);
    const releasers: Array<() => void> = [];

    const mockAdapter: AgentRuntimeAdapter = {
      startTurn(input) {
        input.onEvent({
          kind: 'command',
          visualState: 'error',
          summary: 'Lỗi lệnh: pytest -q (exit 1)',
          detail: '1 failed',
        });
        const completion = new Promise<{ finalSummary: string; sessionThreadId: string }>(
          (resolve) => {
            releasers.push(() =>
              resolve({ finalSummary: `Finished ${input.taskId}`, sessionThreadId: input.taskId }),
            );
          },
        );
        return { completion, interrupt: async () => releasers.forEach((fn) => fn()) };
      },
    };

    const orchestrator = new StudioOrchestrator({
      repo,
      defaultWorkspacePath: path.join(tempDir, 'project-a'),
      adapters: { antigravity: mockAdapter, codex: mockAdapter },
      skipLiveQuotaProbe: true,
    });

    try {
      const wsA = orchestrator.getSnapshot().activeWorkspace!;
      const wsB = orchestrator.registerWorkspace(path.join(tempDir, 'project-b'), {
        activate: false,
      });

      const taskA = orchestrator.createAndStartTask({
        workspaceId: wsA.id,
        deskId: 'codex-logic',
        prompt: 'Chạy test dự án A',
      });
      const taskB = orchestrator.createAndStartTask({
        workspaceId: wsB.id,
        deskId: 'codex-logic',
        prompt: 'Chạy test dự án B',
      });

      expect(taskA.status).toBe('running');
      expect(taskB.status).toBe('running');

      // Duplicate on the same workspace + desk must still be rejected
      expect(() =>
        orchestrator.createAndStartTask({
          workspaceId: wsA.id,
          deskId: 'codex-logic',
          prompt: 'Đè bàn A',
        }),
      ).toThrow();

      const snapA = orchestrator.getSnapshot(wsA.id);
      const snapB = orchestrator.getSnapshot(wsB.id);
      expect(snapA.runningDesksByWorkspace?.[wsA.id]).toContain('codex-logic');
      expect(snapA.runningDesksByWorkspace?.[wsB.id]).toContain('codex-logic');
      expect(snapA.tasks[0]?.id).toBe(taskA.id);
      expect(snapB.tasks[0]?.id).toBe(taskB.id);

      // Mid-turn pytest exit=1 must keep desk visualState active ('running_cmd'), NOT 'error'
      const deskA = snapA.desks.find((d) => d.definition.id === 'codex-logic');
      expect(deskA?.visualState).toBe('running_cmd');
    } finally {
      releasers.forEach((fn) => fn());
      await orchestrator.shutdown();
      db.close();
    }
  });

  it('auto-wakes Antigravity session at 0 wait tokens when Codex completes with notifyWhenDone=true and keeps status compact', async () => {
    const db = openStudioDatabase(path.join(tempDir, 'autowake.sqlite'));
    const repo = new StudioRepository(db);
    const agyPrompts: string[] = [];
    let releaseCodex!: () => void;

    const mockAgyAdapter: AgentRuntimeAdapter = {
      startTurn(input) {
        agyPrompts.push(input.prompt);
        return {
          completion: Promise.resolve({
            finalSummary: `AGY ok (${agyPrompts.length})`,
            sessionThreadId: 'agy-sess-1',
          }),
          interrupt: async () => {},
        };
      },
    };

    const mockCodexAdapter: AgentRuntimeAdapter = {
      startTurn() {
        const completion = new Promise<{ finalSummary: string; sessionThreadId: string }>(
          (resolve) => {
            releaseCodex = () =>
              resolve({
                finalSummary: 'Codex hoàn thành toàn bộ backend & 20/20 tests!',
                sessionThreadId: 'cdx-sess-1',
              });
          },
        );
        return { completion, interrupt: async () => releaseCodex?.() };
      },
    };

    const projA = path.join(tempDir, 'project-a');
    const orchestrator = new StudioOrchestrator({
      repo,
      defaultWorkspacePath: projA,
      adapters: { antigravity: mockAgyAdapter, codex: mockCodexAdapter },
      skipLiveQuotaProbe: true,
    });
    const app = Fastify();
    registerHttpRoutes(app, orchestrator);
    const address = await app.listen({ host: '127.0.0.1', port: 0 });
    const opts = { baseUrl: address, webUrl: 'http://127.0.0.1:5173', ensureAwake: async () => {} };

    try {
      const agyTask = orchestrator.createAndStartTask({
        workspaceId: '',
        deskId: 'agy-lead',
        prompt: 'Làm UI rồi giao backend cho Codex',
      });
      await new Promise((r) => setTimeout(r, 40));
      expect(agyPrompts).toHaveLength(1);

      const dispatchRes = await handleMcpJsonRpc(
        {
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: {
            name: 'office_dispatch_codex',
            arguments: {
              deskId: 'codex-logic',
              workspacePath: projA,
              notifyWhenDone: true,
              prompt: 'SUPER_LONG_CODEX_PROMPT_DO_NOT_ECHO_IN_STATUS',
            },
          },
        },
        opts,
      );
      const dispatched = JSON.parse(dispatchRes!.result!.content[0].text);
      expect(dispatched.autoWakeArmed).toBe(true);

      const statusRes = await handleMcpJsonRpc(
        {
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: {
            name: 'office_get_desk_status',
            arguments: { deskId: 'codex-logic', workspacePath: projA },
          },
        },
        opts,
      );
      const statusBody = JSON.parse(statusRes!.result!.content[0].text);
      expect(statusBody.task.prompt).toBeUndefined();
      expect(statusBody.task.id).toBe(dispatched.taskId);

      // Settle Codex -> should auto-steer agyTask (~350ms timer)
      releaseCodex();
      await vi.waitFor(
        () => {
          expect(agyPrompts.length).toBe(2);
        },
        { timeout: 4000, interval: 50 },
      );
      expect(agyPrompts[1]).toContain('AUTO-WAKE');
      expect(agyPrompts[1]).toContain('Codex hoàn thành toàn bộ backend');
      expect(agyTask.id).toBeTruthy();
    } finally {
      releaseCodex?.();
      await orchestrator.shutdown();
      await app.close();
      db.close();
    }
  });
});
