import type { DeskVisualState } from '@agent-studio/shared';
import type { NormalizedTurnEvent } from './runtimeAdapter.ts';

interface RawAgyToolInfo {
  name?: string;
  parameters?: Record<string, unknown>;
  output?: string;
  error?: { type?: string; message?: string };
}

interface RawAgyStepUpdate {
  conversation_id?: string;
  step_index?: number;
  state?: string;
  step_type?: string;
  tool_name?: string;
  text_delta?: string;
  thought?: string;
  tool_info?: RawAgyToolInfo;
}

interface RawAgyResult {
  conversation_id?: string;
  status?: string;
  response?: string;
  error?: string;
}

interface RawAgyStreamEvent {
  event?: string;
  type?: string;
  conversation_id?: string;
  conversationId?: string;
  init?: { cwd?: string; model?: string; permission_mode?: string };
  step_update?: RawAgyStepUpdate;
  result?: RawAgyResult;
  // Legacy flat fields preserved for backwards compatibility
  status?: string;
  response?: string;
  error?: string;
  thought?: string;
  text?: string;
  tool_name?: string;
  toolName?: string;
  name?: string;
  args?: Record<string, unknown>;
}

function compact(text: string, limit = 190): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  return cleaned.length <= limit ? cleaned : `${cleaned.slice(0, limit - 1)}…`;
}

function classifyToolVisualState(
  toolName: string,
  isDone = false,
): {
  kind: 'read' | 'edit' | 'command';
  visualState: DeskVisualState;
  verb: string;
} {
  const lower = toolName.toLowerCase();
  if (lower.includes('generate_image') || lower.includes('screenshot')) {
    return {
      kind: 'edit',
      visualState: 'editing',
      verb: isDone ? 'Đã tạo/chụp ảnh qua' : 'Đang tạo/chụp ảnh qua',
    };
  }
  if (
    lower.includes('write') ||
    lower.includes('edit') ||
    lower.includes('replace') ||
    lower.includes('sed_file')
  ) {
    return {
      kind: 'edit',
      visualState: 'editing',
      verb: isDone ? 'Đã chỉnh sửa file qua' : 'Đang chỉnh sửa file qua',
    };
  }
  if (lower.includes('browser')) {
    return {
      kind: 'command',
      visualState: 'running_cmd',
      verb: isDone ? 'Đã thao tác trình duyệt qua' : 'Đang thao tác trình duyệt qua',
    };
  }
  if (
    lower.includes('command') ||
    lower.includes('bash') ||
    lower.includes('exec') ||
    lower.includes('mcp')
  ) {
    return {
      kind: 'command',
      visualState: 'running_cmd',
      verb: isDone ? 'Đã thực thi qua' : 'Đang thực thi qua',
    };
  }
  return {
    kind: 'read',
    visualState: 'reading',
    verb: isDone ? 'Đã đọc/tra cứu qua' : 'Đang đọc/tra cứu qua',
  };
}

function formatOfficeOrchestrationSummary(
  rawToolName: string,
  params: Record<string, unknown> | undefined,
  isDone: boolean,
): string | null {
  const nestedTool =
    typeof params?.['ToolName'] === 'string' ? params['ToolName'] : rawToolName;
  const nestedArgs =
    params?.['Arguments'] && typeof params['Arguments'] === 'object'
      ? (params['Arguments'] as Record<string, unknown>)
      : params;
  const lower = nestedTool.toLowerCase();

  if (lower.includes('office_publish_context')) {
    return isDone
      ? 'Đã chốt Hợp đồng API & Khóa vùng file UI trên Ngữ cảnh Chung'
      : 'Đang chốt Hợp đồng API & Khóa vùng file UI chung…';
  }
  if (lower.includes('office_dispatch_codex')) {
    const desk = typeof nestedArgs?.['deskId'] === 'string' ? nestedArgs['deskId'] : 'codex';
    const title =
      typeof nestedArgs?.['title'] === 'string'
        ? nestedArgs['title']
        : typeof nestedArgs?.['prompt'] === 'string'
          ? nestedArgs['prompt'].slice(0, 80)
          : '';
    return `${isDone ? '⚡ Đã tự điều phối sang bàn' : '⚡ Đang điều phối sang bàn'} ${desk}${title ? `: ${title}` : ''}`;
  }
  if (lower.includes('office_wait_for_desk')) {
    const desk = typeof nestedArgs?.['deskId'] === 'string' ? nestedArgs['deskId'] : 'Codex';
    return isDone
      ? `✓ Đã nhận bàn giao kết quả song song từ bàn ${desk}`
      : `⏳ Đang chờ bàn ${desk} hoàn tất nhánh song song…`;
  }
  if (lower.includes('office_get_desk_status')) {
    return isDone ? 'Đã kiểm tra tiến độ bàn Codex' : 'Đang đọc tiến độ bàn Codex…';
  }
  if (lower.includes('office_interrupt_desk')) {
    return 'Đã gửi lệnh ngắt tiến trình bàn Codex';
  }
  return null;
}

function formatAskQuestionTool(params: Record<string, unknown> | undefined): {
  summary: string;
  detail: string | null;
} {
  const rawQuestions = params?.['questions'];
  let list: Array<{ question?: string; options?: unknown[] }> = [];
  if (Array.isArray(rawQuestions)) {
    list = rawQuestions as Array<{ question?: string; options?: unknown[] }>;
  } else if (typeof rawQuestions === 'string') {
    try {
      const parsed = JSON.parse(rawQuestions) as unknown;
      if (Array.isArray(parsed)) {
        list = parsed as Array<{ question?: string; options?: unknown[] }>;
      }
    } catch {
      // Ignore malformed JSON
    }
  }
  if (list.length === 0) {
    return {
      summary: 'Hệ thống hỏi nhanh đã tự bỏ qua (không hỗ trợ popup trên luồng chat CLI)',
      detail: null,
    };
  }
  const formatted = list
    .map((q, idx) => {
      const opts = Array.isArray(q.options) ? q.options.map((o) => `  - ${String(o)}`).join('\n') : '';
      return `${idx + 1}. **${q.question ?? 'Câu hỏi'}**${opts ? `\n${opts}` : ''}`;
    })
    .join('\n\n');
  return {
    summary: `Câu hỏi xác nhận (${list.length} ý — popup tự bỏ qua do chạy CLI):`,
    detail: formatted,
  };
}

function extractTargetPath(params: Record<string, unknown> | undefined): string {
  if (!params) {
    return '';
  }
  const candidates = [
    params['Path'],
    params['TargetFile'],
    params['AbsolutePath'],
    params['OutputPath'],
    params['ImageName'],
    params['path'],
    params['file_path'],
    params['Url'],
  ];
  for (const val of candidates) {
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return '';
}

export function parseAntigravityStreamLine(line: string): NormalizedTurnEvent | null {
  const trimmed = line.trim();
  if (!trimmed) {
    return null;
  }
  if (!trimmed.startsWith('{')) {
    return {
      kind: 'message',
      visualState: 'thinking',
      summary: compact(trimmed),
      detail: trimmed,
    };
  }

  let raw: RawAgyStreamEvent;
  try {
    raw = JSON.parse(trimmed) as RawAgyStreamEvent;
  } catch {
    return {
      kind: 'system',
      visualState: 'thinking',
      summary: compact(trimmed),
      detail: trimmed,
    };
  }

  // 1. Official `agy --output-format stream-json` envelope: event === 'init'
  if (raw.event === 'init') {
    const convId = raw.conversation_id ?? raw.conversationId;
    const modelNote = raw.init?.model ? ` · ${raw.init.model}` : '';
    return {
      kind: 'status',
      visualState: 'thinking',
      summary: `Khởi tạo phiên Antigravity${convId ? ` (${convId.slice(0, 8)})` : ''}${modelNote}`,
      detail: null,
      ...(convId ? { sessionThreadId: convId } : {}),
    };
  }

  // 2. Official `step_update` envelope
  if (raw.event === 'step_update' && raw.step_update) {
    const step = raw.step_update;
    const convId = step.conversation_id ?? raw.conversation_id;

    if (step.step_type === 'user_input' || step.step_type === 'checkpoint') {
      return null;
    }

    if (step.step_type === 'tool') {
      const toolName = step.tool_name ?? step.tool_info?.name ?? 'tool';
      const isDone = step.state === 'DONE';
      const classified = classifyToolVisualState(toolName, isDone);
      const params = step.tool_info?.parameters;
      const targetPath = extractTargetPath(params);
      const cmdHint =
        typeof params?.['CommandLine'] === 'string' ? params['CommandLine'] : '';
      const hint = targetPath || cmdHint;
      const streamKey =
        step.step_index !== undefined ? `agy-tool-${step.step_index}` : undefined;

      if (toolName.toLowerCase() === 'ask_question') {
        const formattedQ = formatAskQuestionTool(params);
        if (formattedQ.detail) {
          return {
            kind: 'message',
            visualState: 'thinking',
            summary: formattedQ.summary,
            detail: formattedQ.detail,
            ...(convId ? { sessionThreadId: convId } : {}),
            ...(streamKey ? { streamKey, mergeMode: 'replace' as const } : {}),
          };
        }
      }

      const detailParts: string[] = [];
      if (params) {
        detailParts.push(JSON.stringify(params, null, 2).slice(0, 1800));
      }
      if (step.tool_info?.error?.message) {
        detailParts.push(`Lỗi bước công cụ: ${step.tool_info.error.message}`);
        return {
          kind: classified.kind,
          visualState: 'error',
          summary: compact(
            `Không hoàn tất ${toolName}${hint ? `: ${hint}` : ''} — ${step.tool_info.error.message}`,
            175,
          ),
          detail: detailParts.join('\n---\n'),
          ...(convId ? { sessionThreadId: convId } : {}),
          ...(streamKey ? { streamKey, mergeMode: 'replace' as const } : {}),
        };
      }
      if (step.tool_info?.output) {
        detailParts.push(step.tool_info.output.slice(0, 2200));
      }

      const officeSummary = formatOfficeOrchestrationSummary(toolName, params, isDone);

      return {
        kind: classified.kind,
        visualState: classified.visualState,
        summary: compact(
          officeSummary ?? `${classified.verb} ${toolName}${hint ? `: ${hint}` : ''}`,
          175,
        ),
        detail: detailParts.join('\n---\n') || null,
        ...(convId ? { sessionThreadId: convId } : {}),
        ...(classified.kind === 'edit' && targetPath ? { touchedFiles: [targetPath] } : {}),
        ...(streamKey ? { streamKey, mergeMode: 'replace' as const } : {}),
      };
    }

    if (step.thought) {
      return {
        kind: 'thought',
        visualState: 'thinking',
        summary: compact(step.thought, 165) || '…',
        detail: step.thought,
        ...(convId ? { sessionThreadId: convId } : {}),
        streamKey: `agy-thought-${step.step_index ?? 'live'}`,
        mergeMode: 'append_text',
      };
    }

    if (step.step_type === 'agent_response' && typeof step.text_delta === 'string' && step.text_delta.length > 0) {
      return {
        kind: 'message',
        visualState: step.state === 'DONE' ? 'done' : 'thinking',
        summary: compact(step.text_delta, 200) || '…',
        detail: step.text_delta,
        ...(convId ? { sessionThreadId: convId } : {}),
        streamKey: `agy-msg-${step.step_index ?? 'live'}`,
        mergeMode: 'append_text',
      };
    }

    return null;
  }

  // 3. Official `result` terminal envelope
  if (raw.event === 'result' && raw.result) {
    const res = raw.result;
    const convId = res.conversation_id ?? raw.conversation_id;
    if (res.status === 'ERROR' || res.error) {
      const errMsg = res.error ?? 'Antigravity CLI báo lỗi thực thi';
      return {
        kind: 'error',
        visualState: 'error',
        summary: compact(errMsg),
        detail: errMsg,
        ...(convId ? { sessionThreadId: convId } : {}),
      };
    }
    const text = res.response?.trim() || 'Antigravity đã hoàn thành lượt chạy.';
    return {
      kind: 'message',
      visualState: res.status === 'INTERRUPTED' ? 'interrupted' : 'done',
      summary: compact(text, 200),
      detail: text,
      ...(convId ? { sessionThreadId: convId } : {}),
      streamKey: 'agy-final-result',
      mergeMode: 'replace',
    };
  }

  // 4. Flat / legacy NDJSON fallback shapes
  const convId = raw.conversation_id ?? raw.conversationId;
  if (raw.error || raw.status === 'ERROR') {
    const errMsg = raw.error ?? 'Antigravity CLI báo lỗi thực thi';
    return {
      kind: 'error',
      visualState: 'error',
      summary: compact(errMsg),
      detail: errMsg,
      ...(convId ? { sessionThreadId: convId } : {}),
    };
  }

  if (raw.thought || raw.type === 'thought' || raw.type === 'thinking') {
    const thoughtText = raw.thought ?? raw.text ?? 'Đang suy luận kiến trúc…';
    return {
      kind: 'thought',
      visualState: 'thinking',
      summary: compact(thoughtText, 165),
      detail: thoughtText,
      ...(convId ? { sessionThreadId: convId } : {}),
    };
  }

  const toolName =
    raw.tool_name ?? raw.toolName ?? (raw.type?.includes('tool') ? raw.name : undefined);
  if (toolName) {
    const classified = classifyToolVisualState(toolName);
    const targetPath = extractTargetPath(raw.args);
    const cmdHint =
      typeof raw.args?.['CommandLine'] === 'string' ? raw.args['CommandLine'] : '';
    const hint = targetPath || cmdHint;
    return {
      kind: classified.kind,
      visualState: classified.visualState,
      summary: compact(`${classified.verb} ${toolName}${hint ? `: ${hint}` : ''}`, 175),
      detail: raw.args ? JSON.stringify(raw.args, null, 2).slice(0, 2500) : null,
      ...(convId ? { sessionThreadId: convId } : {}),
      ...(classified.kind === 'edit' && targetPath ? { touchedFiles: [targetPath] } : {}),
    };
  }

  if (typeof raw.response === 'string' && raw.response.trim().length > 0) {
    return {
      kind: 'message',
      visualState: raw.status === 'SUCCESS' ? 'done' : 'thinking',
      summary: compact(raw.response, 200),
      detail: raw.response,
      ...(convId ? { sessionThreadId: convId } : {}),
    };
  }

  if (typeof raw.text === 'string' && raw.text.trim().length > 0) {
    return {
      kind: 'message',
      visualState: 'thinking',
      summary: compact(raw.text, 200),
      detail: raw.text,
      ...(convId ? { sessionThreadId: convId } : {}),
    };
  }

  if (convId) {
    return {
      kind: 'status',
      visualState: 'thinking',
      summary: `Đã kết nối phiên Antigravity (${convId.slice(0, 8)})`,
      detail: null,
      sessionThreadId: convId,
    };
  }

  return null;
}
