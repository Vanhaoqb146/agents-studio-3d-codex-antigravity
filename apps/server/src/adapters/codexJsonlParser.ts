import type { NormalizedTurnEvent } from './runtimeAdapter.ts';

interface RawCodexEvent {
  type?: string;
  thread_id?: string;
  message?: string;
  error?: { message?: string } | string;
  item?: {
    id?: string;
    type?: string;
    text?: string;
    command?: string | string[];
    status?: string;
    aggregated_output?: string;
    exit_code?: number | null;
    changes?: Array<{ path?: string; kind?: string }>;
  };
}

function truncateText(text: string, maxLen = 220): string {
  const compact = text.replace(/\s+/g, ' ').trim();
  if (compact.length <= maxLen) {
    return compact;
  }
  return `${compact.slice(0, maxLen - 1)}…`;
}

export function stripShellWrapper(rawCmd: string): string {
  let cleaned = rawCmd.trim();
  const wrapperRegex =
    /^"?(?:[A-Za-z]:(?:\\\\|\\|\/)[^"]*?(?:\\\\|\\|\/))?(?:powershell|pwsh|cmd|bash|sh)(?:\.exe)?"?\s+(?:-(?:NoLogo|NoProfile|NonInteractive|ExecutionPolicy\s+\S+)\s+)*(?:-Command|-EncodedCommand|-c|\/d\s+\/s\s+\/c|\/c)\s+/i;
  cleaned = cleaned.replace(wrapperRegex, '').trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned || rawCmd.trim();
}

function formatCommandLabel(cmd: string | string[] | undefined): string {
  if (!cmd) {
    return 'lệnh hệ thống';
  }
  const raw = Array.isArray(cmd) ? cmd.join(' ') : cmd;
  return truncateText(stripShellWrapper(raw), 140);
}

export function parseCodexJsonLine(line: string): NormalizedTurnEvent | null {
  const trimmed = line.trim();
  if (!trimmed) {
    return null;
  }
  if (!trimmed.startsWith('{')) {
    return {
      kind: 'message',
      visualState: 'thinking',
      summary: truncateText(trimmed, 180),
      detail: trimmed,
    };
  }

  let parsed: RawCodexEvent;
  try {
    parsed = JSON.parse(trimmed) as RawCodexEvent;
  } catch {
    return {
      kind: 'system',
      visualState: 'thinking',
      summary: truncateText(trimmed, 180),
      detail: trimmed,
    };
  }

  if (parsed.type === 'thread.started' && parsed.thread_id) {
    return {
      kind: 'status',
      visualState: 'thinking',
      summary: `Khởi tạo phiên Codex (${parsed.thread_id.slice(0, 8)})`,
      detail: null,
      sessionThreadId: parsed.thread_id,
    };
  }

  if (parsed.type === 'turn.started') {
    return {
      kind: 'status',
      visualState: 'thinking',
      summary: 'Codex đang phân tích yêu cầu & ngữ cảnh codebase…',
      detail: null,
    };
  }

  if (
    (parsed.type === 'item.started' ||
      parsed.type === 'item.updated' ||
      parsed.type === 'item.completed') &&
    parsed.item
  ) {
    const item = parsed.item;
    const isCompleted = parsed.type === 'item.completed';
    const streamMeta = item.id
      ? { streamKey: `codex-${item.id}`, mergeMode: 'replace' as const }
      : {};

    if (item.type === 'reasoning') {
      if (!isCompleted && !item.text) {
        return null;
      }
      const text = item.text?.trim() || 'Đang suy luận giải pháp logic…';
      return {
        kind: 'thought',
        visualState: 'thinking',
        summary: truncateText(text, 160),
        detail: text,
        ...streamMeta,
      };
    }

    if (item.type === 'command_execution') {
      const cmdLabel = formatCommandLabel(item.command);
      const isReadCmd = /\b(rg|grep|cat|Get-Content|Get-ChildItem|git diff|git status|git log)\b/i.test(
        cmdLabel,
      );
      if (!isCompleted) {
        return {
          kind: isReadCmd ? 'read' : 'command',
          visualState: isReadCmd ? 'reading' : 'running_cmd',
          summary: isReadCmd ? `Đang đọc/tra cứu: ${cmdLabel}` : `Đang chạy lệnh: ${cmdLabel}`,
          detail: item.aggregated_output ?? null,
          ...streamMeta,
        };
      }
      const hasExplicitExit = item.exit_code !== undefined && item.exit_code !== null;
      const exitNote = hasExplicitExit ? ` (exit ${item.exit_code})` : '';
      const isFailedExit = hasExplicitExit && item.exit_code !== 0;
      return {
        kind: isReadCmd ? 'read' : 'command',
        visualState: isFailedExit ? 'error' : 'done',
        summary: `${isFailedExit ? 'Lỗi lệnh' : 'Hoàn tất lệnh'}: ${cmdLabel}${exitNote}`,
        detail: item.aggregated_output ? item.aggregated_output.slice(0, 4000) : null,
        ...streamMeta,
      };
    }

    if (item.type === 'file_change') {
      const paths = (item.changes ?? [])
        .map((c) => c.path)
        .filter((p): p is string => Boolean(p));
      const label = paths.length > 0 ? paths.join(', ') : 'cập nhật file mã nguồn';
      return {
        kind: 'edit',
        visualState: 'editing',
        summary: `Đã chỉnh sửa: ${truncateText(label, 140)}`,
        detail: paths.join('\n') || null,
        touchedFiles: paths,
        ...streamMeta,
      };
    }

    if (item.type === 'agent_message' && item.text) {
      return {
        kind: 'message',
        visualState: isCompleted ? 'done' : 'thinking',
        summary: truncateText(item.text, 200),
        detail: item.text,
        ...streamMeta,
      };
    }
  }

  if (parsed.type === 'turn.failed' || parsed.type === 'error') {
    const errText =
      typeof parsed.error === 'string'
        ? parsed.error
        : parsed.error?.message ?? parsed.message ?? 'Codex báo lỗi thực thi';
    return {
      kind: 'error',
      visualState: 'error',
      summary: truncateText(errText, 200),
      detail: errText,
    };
  }

  return null;
}
