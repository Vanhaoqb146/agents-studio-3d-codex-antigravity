import { discoverAgyBinary } from '../config.ts';
import { spawnStreamingProcess } from '../process/processTree.ts';
import { resolveAntigravitySessionResume } from './antigravityNativeHistory.ts';
import { parseAntigravityStreamLine } from './antigravityStreamParser.ts';
import { runSimulatedDryRun } from './dryRunSimulator.ts';
import type {
  ActiveAdapterRun,
  AgentRuntimeAdapter,
  TurnCompletionResult,
  TurnExecutionInput,
} from './runtimeAdapter.ts';

function shouldOmitEffortFlag(modelSlug: string): boolean {
  return (
    /-(low|medium|high|xhigh|max)$/i.test(modelSlug) ||
    /orchestrator/i.test(modelSlug)
  );
}

const AUTO_ORCHESTRATE_PROTOCOL = `[CHẾ ĐỘ TRƯỞNG NHÓM TỰ ĐIỀU PHỐI — ĐANG BẬT]
Bạn là Trưởng nhóm Kiến trúc & UI tại Bàn #1, có toàn quyền điều phối 2 bàn chuyên gia Codex qua MCP server "agent-studio-office":
- Phân loại thông minh (Smart Triage):
  1. VIỆC NHỎ / ĐƠN VÙNG (hỏi đáp, giải thích, chỉnh nhỏ 1-2 file giao diện/copy, tạo ảnh/xuất báo cáo lẻ): Tự xử lý dứt điểm ngay tại bàn, KHÔNG gọi Codex lãng phí.
  2. VIỆC ĐA VÙNG / PHỨC TẠP (tính năng có cả UI + Backend/API/Database/State/Thuật toán/Unit Test, hoặc refactor logic nặng): CHỦ ĐỘNG TỰ ĐIỀU PHỐI SONG SONG KHÔNG CẦN HỎI LẠI theo 4 bước (luôn truyền kèm \`workspacePath\` là thư mục dự án hiện tại để hỗ trợ chạy nhiều dự án song song):
     • Bước 1: Gọi office_publish_context chốt rõ apiContracts (kiểu dữ liệu/endpoint) và lockedPaths (khóa chặt các file UI bạn sắp sửa để Codex không chạm vào).
     • Bước 2: Gọi office_dispatch_codex (deskId: "codex-logic", workspacePath, notifyWhenDone: true nếu là task nặng > 2 phút như benchmark/export/test lớn) giao phần Backend/Logic/Test chạy song song ngay lập tức.
     • Bước 3: Tự mình code phần Kiến trúc & Giao diện UI song song trong lúc Codex đang chạy.
     • Bước 4 (TIẾT KIỆM QUOTA — ZERO TOKEN CHỜ):
       - Nếu là task nhẹ (< 2 phút), gọi 1 lần office_wait_for_desk (deskId: "codex-logic", includeDiff: true).
       - Nếu office_wait_for_desk trả về timedOut=true (hoặc bạn đã bật notifyWhenDone: true và đã code xong UI), **TUYỆT ĐỐI KHÔNG lặp vòng gọi wait/get_desk_status liên tục gây đốt token**: hãy báo ngắn cho Sếp biết Codex đang chạy ngầm và **KẾT THÚC LƯỢT NGAY**. Studio sẽ tự động đánh thức đúng phiên này (tốn 0 token trong lúc chờ) ngay khi Codex hoàn tất để bạn khớp nối tiếp!
  3. THANH TRA CHÉO TỰ ĐỘNG: Với thay đổi đa file quan trọng, có thể gọi office_dispatch_codex (deskId: "codex-qa", effort: "medium") kèm danh sách file vừa sửa rồi nhận bàn giao sạch trước khi chốt cho Sếp.`;

const SOLO_MODE_NOTE =
  '[CHẾ ĐỘ ĐƠN LẺ — TẮT TỰ ĐIỀU PHỐI]: Lượt này Sếp tắt Tự điều phối; hãy tự xử lý trực tiếp tại bàn Antigravity, KHÔNG tự gọi office_dispatch_codex trừ khi câu lệnh của Sếp yêu cầu đích danh Codex.';

export function buildAntigravityPrompt(input: TurnExecutionInput): string {
  const parts: string[] = [];
  const isReadOnly = input.isolationMode === 'direct-readonly';
  const shouldAutoOrchestrate = !isReadOnly && input.autoOrchestrate !== false;

  if (!input.resumeSessionId) {
    parts.push(
      `[VAI TRÒ BÀN CHUYÊN MÔN]\n${input.desk.systemRolePrompt}\n- QUAN TRỌNG: TUYỆT ĐỐI KHÔNG gọi tool \`ask_question\` vì Văn Phòng chạy qua luồng chat trực tiếp (không có popup trắc nghiệm; \`ask_question\` sẽ tự trả về rỗng và làm bạn chạy tiếp sai ý). Nếu cần Sếp chốt câu hỏi/lựa chọn trước khi xuất file, hãy viết rõ các câu hỏi ngay trong tin nhắn trả lời rồi DỪNG LƯỢT CHẠY để chờ Sếp trả lời.\n- Khi tạo ảnh (generate_image / chụp màn hình) hoặc xuất file kết quả (.png, .jpg, .pdf, .xlsx, .docx, .csv, .html...), hãy chèn đường dẫn Markdown chuẩn ![mô tả](đường_dẫn_tuyệt_đối) cho ảnh hoặc [tên_file](file:///đường_dẫn_tuyệt_đối) cho file để Văn Phòng hiển thị bản xem trước và nút mở nhanh cho Sếp.`,
    );
  }
  if (isReadOnly) {
    parts.push(
      '[CHẾ ĐỘ CHỈ ĐỌC]: Tuyệt đối KHÔNG sửa đổi hay xóa bất kỳ file nào trong workspace; chỉ khảo sát, phân tích và lập báo cáo/kế hoạch.',
    );
  } else if (shouldAutoOrchestrate) {
    parts.push(AUTO_ORCHESTRATE_PROTOCOL);
  } else {
    parts.push(SOLO_MODE_NOTE);
  }
  if (input.contextCapsule) {
    parts.push(input.contextCapsule);
  }
  if (input.imageFilePaths.length > 0) {
    const fileLines = input.imageFilePaths.map((p) => `- ${p}`).join('\n');
    parts.push(
      `[ATTACHED SCREENSHOT FILES — USE view_file / read_file TO INSPECT THEM]\n${fileLines}`,
    );
  }
  parts.push(
    input.resumeSessionId
      ? `[CHỈ ĐẠO NỐI TIẾP / NẮN HƯỚNG TỪ ANH]\n${input.prompt}`
      : `[NHIỆM VỤ TỪ SẾP]\n${input.prompt}`,
  );
  return parts.join('\n\n');
}

export function buildAntigravityArgs(
  input: TurnExecutionInput,
  options?: { omitEffort?: boolean },
): string[] {
  const isReadOnly = input.isolationMode === 'direct-readonly';
  const allowFullTools = !isReadOnly && input.fullApproval !== false;
  const args: string[] = [
    '--input-format',
    'stream-json',
    '--output-format',
    'stream-json',
  ];

  if (isReadOnly) {
    args.push('--mode', 'plan');
  } else if (allowFullTools) {
    args.push('--dangerously-skip-permissions');
  } else {
    args.push('--mode', 'accept-edits');
  }

  const cleanModel =
    input.model && input.model !== 'Antigravity App (Live)' ? input.model.trim() : '';
  if (cleanModel) {
    args.push('--model', cleanModel);
  }
  if (
    !options?.omitEffort &&
    input.effort &&
    (!cleanModel || !shouldOmitEffortFlag(cleanModel))
  ) {
    args.push('--effort', input.effort);
  }
  if (input.resumeSessionId) {
    args.push('--conversation', input.resumeSessionId);
  }
  return args;
}

export function buildAntigravityStdinJsonLine(input: TurnExecutionInput): string {
  const promptText = buildAntigravityPrompt(input);
  return `${JSON.stringify({ event: 'user', message: { content: promptText } })}\n`;
}

export class AntigravityRuntimeAdapter implements AgentRuntimeAdapter {
  startTurn(input: TurnExecutionInput): ActiveAdapterRun {
    if (input.dryRun) {
      return runSimulatedDryRun(input, 'Antigravity');
    }

    const agyBin = discoverAgyBinary();
    if (!agyBin) {
      throw new Error(
        'Chưa phát hiện agy.exe trên máy. Anh có thể bật "Mô phỏng" hoặc cài agy CLI: irm https://antigravity.google/cli/install.ps1 | iex',
      );
    }

    const resume = resolveAntigravitySessionResume(input.resumeSessionId);
    let effectiveInput: TurnExecutionInput = input;
    let capturedSessionId: string | null = null;

    if (resume.mode === 'native-cli') {
      capturedSessionId = resume.conversationId;
    } else if (resume.mode === 'desktop-bridge') {
      input.onEvent({
        kind: 'status',
        visualState: 'thinking',
        summary: `Đã kế thừa mạch hội thoại từ Antigravity App (${resume.sourceConversationId.slice(0, 8)}) sang phiên Văn Phòng mới`,
        detail: resume.handoffTranscript,
      });
      const mergedContext = [input.contextCapsule, resume.handoffTranscript]
        .filter((part): part is string => Boolean(part && part.trim()))
        .join('\n\n');
      effectiveInput = {
        ...input,
        resumeSessionId: null,
        contextCapsule: mergedContext,
      };
    } else if (resume.mode === 'missing-fallback') {
      input.onEvent({
        kind: 'status',
        visualState: 'thinking',
        summary: `Phiên cũ (${resume.missingId.slice(0, 8)}) không có trong kho CLI — tự động khởi tạo phiên Văn Phòng mới`,
        detail: null,
      });
      effectiveInput = {
        ...input,
        resumeSessionId: null,
      };
    }

    const stdinLine = buildAntigravityStdinJsonLine(effectiveInput);
    let wasInterrupted = false;
    let activeProc: ReturnType<typeof spawnStreamingProcess> | null = null;

    const runAttempt = (omitEffort: boolean): Promise<TurnCompletionResult> => {
      const args = buildAntigravityArgs(effectiveInput, { omitEffort });
      const responseChunks: string[] = [];
      let finalResultText = '';
      const stderrLines: string[] = [];

      const proc = spawnStreamingProcess({
        executable: agyBin,
        args,
        cwd: input.workingDirectory,
        stdinText: stdinLine,
        onStdoutLine: (line) => {
          const event = parseAntigravityStreamLine(line);
          if (!event) {
            return;
          }
          if (event.sessionThreadId) {
            capturedSessionId = event.sessionThreadId;
          }
          if (event.kind === 'message' && event.detail) {
            if (event.visualState === 'done') {
              finalResultText = event.detail;
            } else {
              responseChunks.push(event.detail);
            }
          }
          input.onEvent(event);
        },
        onStderrLine: (line) => {
          const clean = line.trim();
          if (clean) {
            stderrLines.push(clean);
          }
        },
      });
      activeProc = proc;

      return proc.waitForExit.then(({ code }) => {
        const assembled = finalResultText || responseChunks.join('');
        if (wasInterrupted) {
          return {
            finalSummary: assembled || 'Đã ngắt lượt chạy Antigravity theo lệnh chỉ huy.',
            sessionThreadId: capturedSessionId,
          };
        }
        if (code !== 0) {
          const reason =
            stderrLines.slice(-6).join('\n') || `Antigravity CLI kết thúc với mã lỗi ${code}`;
          if (
            !omitEffort &&
            args.includes('--effort') &&
            /--effort is not supported/i.test(reason)
          ) {
            return runAttempt(true);
          }
          throw new Error(reason);
        }
        return {
          finalSummary: assembled || 'Antigravity đã hoàn thành nhiệm vụ.',
          sessionThreadId: capturedSessionId,
        };
      });
    };

    const completion = runAttempt(false);

    return {
      completion,
      interrupt: async (forceImmediate?: boolean) => {
        wasInterrupted = true;
        await activeProc?.interrupt(forceImmediate);
      },
    };
  }
}
