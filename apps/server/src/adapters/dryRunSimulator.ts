import fs from 'node:fs';
import type {
  ActiveAdapterRun,
  NormalizedTurnEvent,
  TurnCompletionResult,
  TurnExecutionInput,
} from './runtimeAdapter.ts';

export function runSimulatedDryRun(
  input: TurnExecutionInput,
  engineLabel: string,
): ActiveAdapterRun {
  let cancelled = false;
  let activeTimer: ReturnType<typeof setTimeout> | null = null;
  let rejectSleep: (() => void) | null = null;

  const sessionId = input.resumeSessionId ?? `sim-${input.desk.id}-${Date.now().toString(36)}`;

  const sleep = (ms: number): Promise<void> =>
    new Promise((resolve, reject) => {
      rejectSleep = () => reject(new Error('SIM_INTERRUPTED'));
      activeTimer = setTimeout(() => {
        activeTimer = null;
        rejectSleep = null;
        resolve();
      }, ms);
    });

  let topFiles: string[] = [];
  try {
    topFiles = fs
      .readdirSync(input.workingDirectory)
      .filter((name) => !name.startsWith('.'))
      .slice(0, 5);
  } catch {
    topFiles = ['README.md', 'package.json'];
  }

  const steps: Array<{ delayMs: number; event: NormalizedTurnEvent }> = [
    {
      delayMs: 350,
      event: {
        kind: 'status',
        visualState: 'thinking',
        summary: `[Mô phỏng ${engineLabel}] Khởi tạo bàn ${input.desk.title}`,
        detail: `Session: ${sessionId} | Chế độ: ${input.isolationMode}`,
        sessionThreadId: sessionId,
      },
    },
    {
      delayMs: 1100,
      event: {
        kind: 'thought',
        visualState: 'thinking',
        summary: `Phân tích yêu cầu: "${input.prompt.slice(0, 90)}"`,
        detail: `Vai trò chuyên môn: ${input.desk.specialtySummary}`,
      },
    },
    {
      delayMs: 1300,
      event: {
        kind: 'read',
        visualState: 'reading',
        summary: `Đang khảo sát cấu trúc dự án (${topFiles.join(', ') || 'thư mục gốc'})`,
        detail: `Working directory: ${input.workingDirectory}`,
      },
    },
    {
      delayMs: 1400,
      event:
        input.isolationMode === 'direct-readonly'
          ? {
              kind: 'command',
              visualState: 'running_cmd',
              summary: 'Đang đối chiếu git status & kiểm tra ranh giới module…',
              detail: 'Read-only audit step (không ghi đè mã nguồn).',
            }
          : {
              kind: 'edit',
              visualState: 'editing',
              summary: 'Mô phỏng bước cập nhật module theo kiến trúc phân tách…',
              detail: 'Chế độ Dry-Run không ghi file thật lên đĩa để giữ sạch repo.',
            },
    },
    {
      delayMs: 1100,
      event: {
        kind: 'message',
        visualState: 'done',
        summary: `[Mô phỏng hoàn tất] ${input.desk.title} đã xử lý xong yêu cầu.`,
        detail: `Tóm tắt mô phỏng (${engineLabel}):\n- Yêu cầu: ${input.prompt}\n- Thư mục thực thi: ${input.workingDirectory}\n- Các mục đã quét: ${topFiles.join(', ') || '(trống)'}`,
      },
    },
  ];

  const completion: Promise<TurnCompletionResult> = (async () => {
    try {
      for (const step of steps) {
        if (cancelled) {
          break;
        }
        await sleep(step.delayMs);
        if (cancelled) {
          break;
        }
        input.onEvent(step.event);
      }
    } catch {
      // Interrupted mid-sleep
    }

    if (cancelled) {
      return {
        finalSummary: `Đã ngắt mô phỏng tại bàn ${input.desk.title} theo lệnh của anh.`,
        sessionThreadId: sessionId,
      };
    }

    return {
      finalSummary: `[Dry-Run] ${input.desk.title} đã hoàn tất kịch bản kiểm thử luồng.`,
      sessionThreadId: sessionId,
    };
  })();

  return {
    completion,
    interrupt: async () => {
      cancelled = true;
      if (activeTimer) {
        clearTimeout(activeTimer);
        activeTimer = null;
      }
      if (rejectSleep) {
        rejectSleep();
        rejectSleep = null;
      }
    },
  };
}
