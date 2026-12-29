import fs from 'node:fs';
import path from 'node:path';
import type { AntigravityLiveSessionPulse } from '@agent-studio/shared';
import { discoverAntigravityBrainDir } from '../config.ts';

const FRIENDLY_STEP_LABELS: Record<string, string> = {
  PLANNER_RESPONSE: 'Phiên Antigravity Desktop đang trả lời / lập kế hoạch',
  USER_INPUT: 'Vừa nhận yêu cầu mới trên Antigravity Desktop',
  RUN_COMMAND: 'Đang chạy lệnh terminal trên Antigravity Desktop',
  WRITE_FILE: 'Đang tạo file mới trên Antigravity Desktop',
  EDIT_FILE: 'Đang chỉnh sửa code trên Antigravity Desktop',
  READ_FILE: 'Đang đọc mã nguồn trên Antigravity Desktop',
  SEARCH_WEB: 'Đang tra cứu tài liệu trên Antigravity Desktop',
};

function formatFriendlyStep(rawType: string): string {
  const cleanKey = rawType.replace(/^CORTEX_STEP_TYPE_/i, '').toUpperCase();
  if (cleanKey === 'GENERIC' || cleanKey === 'ACTIVITY' || cleanKey === 'SESSION') {
    return 'Phiên Antigravity Desktop đang mở sẵn sàng';
  }
  return FRIENDLY_STEP_LABELS[cleanKey] ?? 'Phiên Antigravity Desktop đang hoạt động';
}

function extractSafeSummaryFromTranscriptTail(tailContent: string): {
  stepType: string;
  summary: string;
} {
  const lines = tailContent
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('{'));

  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const rawLine = lines[i];
    if (!rawLine) {
      continue;
    }
    try {
      const parsed = JSON.parse(rawLine) as Record<string, unknown>;
      const stepType =
        typeof parsed['type'] === 'string'
          ? parsed['type']
          : typeof parsed['step_type'] === 'string'
            ? parsed['step_type']
            : 'activity';

      const focus =
        typeof parsed['focus'] === 'string'
          ? parsed['focus']
          : typeof parsed['toolSummary'] === 'string'
            ? parsed['toolSummary']
            : typeof parsed['tool_name'] === 'string'
              ? `Tool: ${parsed['tool_name']}`
              : null;

      return {
        stepType,
        summary: focus ? focus.slice(0, 120) : formatFriendlyStep(stepType),
      };
    } catch {
      // Ignore malformed tail fragment
    }
  }

  return {
    stepType: 'session',
    summary: 'Phiên làm việc Antigravity Desktop đang mở',
  };
}

export function readRecentAntigravityAppPulses(maxItems = 3): AntigravityLiveSessionPulse[] {
  const brainDir = discoverAntigravityBrainDir();
  if (!brainDir) {
    return [];
  }

  let folders: Array<{ id: string; transcriptPath: string; mtimeMs: number }> = [];
  try {
    folders = fs
      .readdirSync(brainDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => {
        const transcriptPath = path.join(
          brainDir,
          entry.name,
          '.system_generated',
          'logs',
          'transcript.jsonl',
        );
        if (!fs.existsSync(transcriptPath)) {
          return null;
        }
        const stat = fs.statSync(transcriptPath);
        return {
          id: entry.name,
          transcriptPath,
          mtimeMs: stat.mtimeMs,
        };
      })
      .filter((item): item is { id: string; transcriptPath: string; mtimeMs: number } =>
        Boolean(item),
      )
      .sort((a, b) => b.mtimeMs - a.mtimeMs)
      .slice(0, maxItems);
  } catch {
    return [];
  }

  return folders.map((item) => {
    let tail = '';
    try {
      const stat = fs.statSync(item.transcriptPath);
      const readBytes = Math.min(stat.size, 8192);
      const fd = fs.openSync(item.transcriptPath, 'r');
      try {
        const buffer = Buffer.alloc(readBytes);
        fs.readSync(fd, buffer, 0, readBytes, Math.max(0, stat.size - readBytes));
        tail = buffer.toString('utf8');
      } finally {
        fs.closeSync(fd);
      }
    } catch {
      tail = '';
    }

    const extracted = extractSafeSummaryFromTranscriptTail(tail);
    return {
      conversationId: item.id,
      lastStepType: extracted.stepType,
      summary: extracted.summary,
      updatedAt: new Date(item.mtimeMs).toISOString(),
    };
  });
}
