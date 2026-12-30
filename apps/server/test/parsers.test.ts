import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { DESK_VISUAL_STATES } from '@agent-studio/shared';
import { MCP_TOOLS } from '../../../packages/mcp-bridge/src/tools.mjs';
import { parseCodexJsonLine } from '../src/adapters/codexJsonlParser.ts';
import { parseAntigravityStreamLine } from '../src/adapters/antigravityStreamParser.ts';
import {
  listNativeAntigravitySessions,
  resolveAntigravitySessionResume,
} from '../src/adapters/antigravityNativeHistory.ts';
import { readNativeAntigravityEvents } from '../src/adapters/antigravityTranscriptReader.ts';
import { readNativeCodexEvents } from '../src/codex/nativeHistoryService.ts';

describe('Codex JSONL stream parser', () => {
  it('extracts thread_id on thread.started', () => {
    const ev = parseCodexJsonLine(
      JSON.stringify({ type: 'thread.started', thread_id: 'thr_abc123456' }),
    );
    expect(ev?.sessionThreadId).toBe('thr_abc123456');
    expect(ev?.visualState).toBe('thinking');
  });

  it('classifies read commands vs shell execution commands and emits codex streamKey', () => {
    const readEv = parseCodexJsonLine(
      JSON.stringify({
        type: 'item.started',
        item: {
          id: 'item_7',
          type: 'command_execution',
          command: 'rg "StudioOrchestrator" apps/server',
        },
      }),
    );
    expect(readEv?.kind).toBe('read');
    expect(readEv?.visualState).toBe('reading');
    expect(readEv?.streamKey).toBe('codex-item_7');
    expect(readEv?.mergeMode).toBe('replace');

    const execEv = parseCodexJsonLine(
      JSON.stringify({
        type: 'item.started',
        item: {
          type: 'command_execution',
          command:
            '"C:\\\\Windows\\\\System32\\\\WindowsPowerShell\\\\v1.0\\\\powershell.exe" -Command "npm.cmd test"',
        },
      }),
    );
    expect(execEv?.kind).toBe('command');
    expect(execEv?.visualState).toBe('running_cmd');
    expect(execEv?.summary).toContain('npm.cmd test');
    expect(execEv?.summary).not.toContain('powershell.exe');

    const completedOk = parseCodexJsonLine(
      JSON.stringify({
        type: 'item.completed',
        item: {
          id: 'item_8',
          type: 'command_execution',
          command: 'npm.cmd test',
          exit_code: 0,
        },
      }),
    );
    expect(completedOk?.visualState).toBe('done');
    expect(completedOk?.summary).toContain('Hoàn tất lệnh');

    const completedFail = parseCodexJsonLine(
      JSON.stringify({
        type: 'item.completed',
        item: {
          id: 'item_9',
          type: 'command_execution',
          command: 'npm.cmd test',
          exit_code: 1,
        },
      }),
    );
    expect(completedFail?.visualState).toBe('error');
    expect(completedFail?.summary).toContain('Lỗi lệnh');
  });

  it('keeps MCP office_publish_context visualState enum 100% synchronized with DESK_VISUAL_STATES', () => {
    const pubTool = MCP_TOOLS.find((t: { name: string }) => t.name === 'office_publish_context');
    const mcpEnum = pubTool?.inputSchema?.properties?.visualState?.enum;
    expect(mcpEnum).toEqual([...DESK_VISUAL_STATES]);
  });

  it('maps file_change and errors accurately', () => {
    const editEv = parseCodexJsonLine(
      JSON.stringify({
        type: 'item.completed',
        item: {
          type: 'file_change',
          changes: [{ path: 'src/core/calc.ts', kind: 'update' }],
        },
      }),
    );
    expect(editEv?.kind).toBe('edit');
    expect(editEv?.visualState).toBe('editing');
    expect(editEv?.summary).toContain('src/core/calc.ts');

    const errEv = parseCodexJsonLine(
      JSON.stringify({
        type: 'turn.failed',
        error: { message: 'Sandbox write denied' },
      }),
    );
    expect(errEv?.kind).toBe('error');
    expect(errEv?.visualState).toBe('error');
  });
});

describe('Antigravity NDJSON stream parser', () => {
  it('classifies legacy flat tool calls and completion envelopes', () => {
    const editTool = parseAntigravityStreamLine(
      JSON.stringify({
        conversation_id: 'conv-999',
        tool_name: 'edit_file',
        args: { Path: 'apps/web/src/App.tsx' },
      }),
    );
    expect(editTool?.sessionThreadId).toBe('conv-999');
    expect(editTool?.visualState).toBe('editing');

    const finalMsg = parseAntigravityStreamLine(
      JSON.stringify({
        conversation_id: 'conv-999',
        status: 'SUCCESS',
        response: 'Đã nâng cấp xong giao diện Header.',
      }),
    );
    expect(finalMsg?.kind).toBe('message');
    expect(finalMsg?.visualState).toBe('done');
  });

  it('parses official agy --output-format stream-json envelopes accurately', () => {
    const initEv = parseAntigravityStreamLine(
      JSON.stringify({
        event: 'init',
        conversation_id: 'conv-live-01',
        init: { model: 'gemini-4-carbon-high' },
      }),
    );
    expect(initEv?.kind).toBe('status');
    expect(initEv?.sessionThreadId).toBe('conv-live-01');
    expect(initEv?.summary).toContain('gemini-4-carbon-high');

    const toolEv = parseAntigravityStreamLine(
      JSON.stringify({
        event: 'step_update',
        step_update: {
          conversation_id: 'conv-live-01',
          step_index: 2,
          state: 'DONE',
          step_type: 'tool',
          tool_name: 'edit_file',
          tool_info: {
            name: 'edit_file',
            parameters: { Path: 'apps/web/src/App.tsx' },
            output: 'ok',
          },
        },
      }),
    );
    expect(toolEv?.kind).toBe('edit');
    expect(toolEv?.visualState).toBe('editing');
    expect(toolEv?.summary).toContain('Đã chỉnh sửa file qua');
    expect(toolEv?.touchedFiles).toContain('apps/web/src/App.tsx');
    expect(toolEv?.streamKey).toBe('agy-tool-2');
    expect(toolEv?.mergeMode).toBe('replace');

    const missingFileProbeEv = parseAntigravityStreamLine(
      JSON.stringify({
        event: 'step_update',
        step_update: {
          conversation_id: 'conv-live-01',
          step_index: 20,
          state: 'DONE',
          step_type: 'tool',
          tool_name: 'read_file',
          tool_info: {
            name: 'read_file',
            parameters: { Path: 'D:\\repo\\missing.md' },
            error: { message: 'file does not exist' },
          },
        },
      }),
    );
    expect(missingFileProbeEv?.kind).toBe('read');
    expect(missingFileProbeEv?.visualState).toBe('error');
    expect(missingFileProbeEv?.summary).toContain('missing.md');
    expect(missingFileProbeEv?.summary).toContain('file does not exist');
    expect(missingFileProbeEv?.detail).toContain('file does not exist');

    const deltaEv = parseAntigravityStreamLine(
      JSON.stringify({
        event: 'step_update',
        step_update: {
          conversation_id: 'conv-live-01',
          step_index: 3,
          state: 'ACTIVE',
          step_type: 'agent_response',
          text_delta: ' Xin chào anh',
        },
      }),
    );
    expect(deltaEv?.kind).toBe('message');
    expect(deltaEv?.visualState).toBe('thinking');
    expect(deltaEv?.detail).toBe(' Xin chào anh');
    expect(deltaEv?.streamKey).toBe('agy-msg-3');
    expect(deltaEv?.mergeMode).toBe('append_text');

    const newlineDeltaEv = parseAntigravityStreamLine(
      JSON.stringify({
        event: 'step_update',
        step_update: {
          conversation_id: 'conv-live-01',
          step_index: 3,
          state: 'ACTIVE',
          step_type: 'agent_response',
          text_delta: '\n\n',
        },
      }),
    );
    expect(newlineDeltaEv?.kind).toBe('message');
    expect(newlineDeltaEv?.detail).toBe('\n\n');
    expect(newlineDeltaEv?.streamKey).toBe('agy-msg-3');

    const resultEv = parseAntigravityStreamLine(
      JSON.stringify({
        event: 'result',
        result: {
          conversation_id: 'conv-live-01',
          status: 'SUCCESS',
          response: 'Hoàn tất UI',
        },
      }),
    );
    expect(resultEv?.kind).toBe('message');
    expect(resultEv?.visualState).toBe('done');
    expect(resultEv?.detail).toBe('Hoàn tất UI');
    expect(resultEv?.streamKey).toBe('agy-final-result');
    expect(resultEv?.mergeMode).toBe('replace');

    const dispatchEv = parseAntigravityStreamLine(
      JSON.stringify({
        event: 'step_update',
        step_update: {
          conversation_id: 'conv-live-01',
          step_index: 4,
          state: 'DONE',
          step_type: 'tool',
          tool_name: 'call_mcp_tool',
          tool_info: {
            name: 'call_mcp_tool',
            parameters: {
              ServerName: 'agent-studio-office',
              ToolName: 'office_dispatch_codex',
              Arguments: { deskId: 'codex-logic', title: 'Xây API đơn hàng' },
            },
          },
        },
      }),
    );
    expect(dispatchEv?.summary).toContain('Đã tự điều phối sang bàn codex-logic');
    expect(dispatchEv?.summary).toContain('Xây API đơn hàng');

    const askEv = parseAntigravityStreamLine(
      JSON.stringify({
        event: 'step_update',
        step_update: {
          conversation_id: 'conv-live-01',
          step_index: 5,
          state: 'ACTIVE',
          step_type: 'tool',
          tool_name: 'ask_question',
          tool_info: {
            name: 'ask_question',
            parameters: {
              questions: JSON.stringify([
                { question: 'Xuất 1 hay 5 biên bản?', options: ['1 file tổng hợp', '5 file riêng'] },
              ]),
            },
          },
        },
      }),
    );
    expect(askEv?.kind).toBe('message');
    expect(askEv?.detail).toContain('Xuất 1 hay 5 biên bản?');
    expect(askEv?.detail).toContain('5 file riêng');
  });
});

describe('Antigravity CLI vs Desktop App session history & handoff resolver', () => {
  it('lists both CLI and Desktop sessions with clean Vietnamese titles and resolves resume modes safely', () => {
    const tempGemini = fs.mkdtempSync(path.join(os.tmpdir(), 'mock-gemini-root-'));
    try {
      // 1. CLI session (exists in antigravity-cli/conversations & brain)
      const cliConvDir = path.join(tempGemini, 'antigravity-cli', 'conversations');
      const cliLogDir = path.join(
        tempGemini,
        'antigravity-cli',
        'brain',
        'cli-uuid-1',
        '.system_generated',
        'logs',
      );
      fs.mkdirSync(cliConvDir, { recursive: true });
      fs.mkdirSync(cliLogDir, { recursive: true });
      fs.writeFileSync(path.join(cliConvDir, 'cli-uuid-1.db'), 'sqlite-placeholder', 'utf8');
      fs.writeFileSync(
        path.join(cliLogDir, 'transcript.jsonl'),
        `${JSON.stringify({
          type: 'USER_INPUT',
          content:
            '<USER_REQUEST>\n[VAI TRÒ BÀN CHUYÊN MÔN]\nLead UI\n\n[NHIỆM VỤ TỪ ANH CHỈ HUY]\nTối ưu giao diện bảng giá\n</USER_REQUEST>',
        })}\n`,
        'utf8',
      );

      // 2. Desktop App session (exists only in antigravity/brain, NOT in antigravity-cli/conversations)
      const appLogDir = path.join(
        tempGemini,
        'antigravity',
        'brain',
        'app-uuid-2',
        '.system_generated',
        'logs',
      );
      fs.mkdirSync(appLogDir, { recursive: true });
      fs.writeFileSync(
        path.join(appLogDir, 'transcript.jsonl'),
        [
          JSON.stringify({
            type: 'USER_INPUT',
            content: '<USER_REQUEST>\nThiết kế kiến trúc Văn Phòng 3D\n</USER_REQUEST>',
          }),
          JSON.stringify({
            type: 'USER_INPUT',
            content: 'The following is a <SYSTEM_MESSAGE> task finished notification',
          }),
          JSON.stringify({
            type: 'PLANNER_RESPONSE',
            content: 'Em đã lên xong kiến trúc 3 bàn.',
          }),
        ].join('\n'),
        'utf8',
      );

      // 3. Subagent child session & other-project session in conversation_summaries.db
      const subagentLogDir = path.join(
        tempGemini,
        'antigravity',
        'brain',
        'subagent-uuid-3',
        '.system_generated',
        'logs',
      );
      const otherProjLogDir = path.join(
        tempGemini,
        'antigravity',
        'brain',
        'other-uuid-4',
        '.system_generated',
        'logs',
      );
      fs.mkdirSync(subagentLogDir, { recursive: true });
      fs.mkdirSync(otherProjLogDir, { recursive: true });
      fs.writeFileSync(
        path.join(subagentLogDir, 'transcript.jsonl'),
        `${JSON.stringify({ type: 'USER_INPUT', content: 'Subagent task' })}\n`,
        'utf8',
      );
      fs.writeFileSync(
        path.join(otherProjLogDir, 'transcript.jsonl'),
        `${JSON.stringify({ type: 'USER_INPUT', content: 'Other project task' })}\n`,
        'utf8',
      );

      const summaryDb = new DatabaseSync(
        path.join(tempGemini, 'antigravity', 'conversation_summaries.db'),
      );
      summaryDb.exec(`
        CREATE TABLE conversation_summaries (
          conversation_id TEXT PRIMARY KEY,
          title TEXT NOT NULL DEFAULT '',
          workspace_uris TEXT NOT NULL DEFAULT '[]',
          parent_conversation_id TEXT NOT NULL DEFAULT '',
          nesting_depth INTEGER NOT NULL DEFAULT 0,
          killed NUMERIC NOT NULL DEFAULT 0
        );
      `);
      const ins = summaryDb.prepare(
        `INSERT INTO conversation_summaries (conversation_id, title, workspace_uris, parent_conversation_id, nesting_depth, killed)
         VALUES (?, ?, ?, ?, ?, ?)`,
      );
      ins.run(
        'app-uuid-2',
        'Văn Phòng Agents 3D',
        JSON.stringify(['file:///d%3A/1.PROJECT/3.%20CA_NHAN/12.Van_Phong_Agents']),
        '',
        0,
        0,
      );
      ins.run(
        'subagent-uuid-3',
        'Browser Subagent',
        JSON.stringify(['file:///d%3A/1.PROJECT/3.%20CA_NHAN/12.Van_Phong_Agents']),
        'app-uuid-2',
        1,
        0,
      );
      ins.run(
        'other-uuid-4',
        'Dự Án Video Khác',
        JSON.stringify(['file:///d%3A/7.SX_VIDEO_KENH']),
        '',
        0,
        0,
      );
      summaryDb.close();

      const sessions = listNativeAntigravitySessions(
        'D:\\1.PROJECT\\3. CA_NHAN\\12.Van_Phong_Agents',
        20,
        tempGemini,
      );
      // Subagent must be filtered out -> 3 top-level sessions remain (cli-uuid-1, app-uuid-2, other-uuid-4)
      expect(sessions).toHaveLength(3);
      expect(sessions.some((s) => s.threadId === 'subagent-uuid-3')).toBe(false);

      const cliItem = sessions.find((s) => s.threadId === 'cli-uuid-1');
      const appItem = sessions.find((s) => s.threadId === 'app-uuid-2');
      const otherItem = sessions.find((s) => s.threadId === 'other-uuid-4');

      expect(cliItem?.title).toBe('Tối ưu giao diện bảng giá');
      expect(cliItem?.sourceBadge).toContain('CLI');

      expect(appItem?.title).toBe('Văn Phòng Agents 3D');
      expect(appItem?.sourceBadge).toContain('Antigravity App');
      expect(appItem?.matchesActiveWorkspace).toBe(true);

      expect(otherItem?.title).toBe('Dự Án Video Khác');
      expect(otherItem?.matchesActiveWorkspace).toBe(false);

      expect(resolveAntigravitySessionResume('cli-uuid-1', tempGemini)).toEqual({
        mode: 'native-cli',
        conversationId: 'cli-uuid-1',
      });

      const appRes = resolveAntigravitySessionResume('app-uuid-2', tempGemini);
      expect(appRes.mode).toBe('desktop-bridge');
      if (appRes.mode === 'desktop-bridge') {
        expect(appRes.handoffTranscript).toContain('Thiết kế kiến trúc Văn Phòng 3D');
        expect(appRes.handoffTranscript).toContain('Em đã lên xong kiến trúc 3 bàn.');
        expect(appRes.handoffTranscript).not.toContain('<SYSTEM_MESSAGE>');
      }

      expect(resolveAntigravitySessionResume('unknown-id', tempGemini)).toEqual({
        mode: 'missing-fallback',
        missingId: 'unknown-id',
      });

      const agyEvents = readNativeAntigravityEvents('app-uuid-2', tempGemini);
      expect(agyEvents).toHaveLength(2);
      expect(agyEvents[0]?.kind).toBe('system');
      expect(agyEvents[0]?.detail).toBe('Thiết kế kiến trúc Văn Phòng 3D');
      expect(agyEvents[1]?.kind).toBe('message');
      expect(agyEvents[1]?.detail).toBe('Em đã lên xong kiến trúc 3 bàn.');
    } finally {
      fs.rmSync(tempGemini, { recursive: true, force: true });
    }
  });

  it('reads user and assistant conversation turns from native Codex session JSONL', () => {
    const tempCodex = fs.mkdtempSync(path.join(os.tmpdir(), 'mock-codex-events-'));
    try {
      const sessDir = path.join(tempCodex, 'sessions', '2026', '12', '27');
      fs.mkdirSync(sessDir, { recursive: true });
      const threadId = '01a2a1d5-96f3-7f02-a5b2-6b99bab42105';
      fs.writeFileSync(
        path.join(sessDir, `rollout-2026-12-27T10-00-00-${threadId}.jsonl`),
        [
          JSON.stringify({ type: 'session_meta', payload: { id: threadId, cwd: 'D:\\repo' } }),
          JSON.stringify({
            type: 'response_item',
            payload: {
              type: 'message',
              role: 'user',
              content: [{ type: 'input_text', text: '# AGENTS.md instructions\nignore me' }],
            },
          }),
          JSON.stringify({
            type: 'response_item',
            payload: {
              type: 'message',
              role: 'user',
              content: [{ type: 'input_text', text: 'Viết module tính giá cho anh' }],
            },
          }),
          JSON.stringify({
            type: 'response_item',
            payload: {
              type: 'message',
              role: 'assistant',
              content: [{ type: 'output_text', text: 'Đã hoàn tất module tính giá.' }],
            },
          }),
        ].join('\n'),
        'utf8',
      );

      const events = readNativeCodexEvents(threadId, tempCodex);
      expect(events).toHaveLength(2);
      expect(events[0]?.kind).toBe('system');
      expect(events[0]?.detail).toBe('Viết module tính giá cho anh');
      expect(events[1]?.kind).toBe('message');
      expect(events[1]?.detail).toBe('Đã hoàn tất module tính giá.');
    } finally {
      fs.rmSync(tempCodex, { recursive: true, force: true });
    }
  });
});
