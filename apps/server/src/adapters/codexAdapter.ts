import { discoverCodexBinary } from '../config.ts';
import { spawnStreamingProcess } from '../process/processTree.ts';
import { parseCodexJsonLine } from './codexJsonlParser.ts';
import { runSimulatedDryRun } from './dryRunSimulator.ts';
import type {
  ActiveAdapterRun,
  AgentRuntimeAdapter,
  TurnCompletionResult,
  TurnExecutionInput,
} from './runtimeAdapter.ts';

export function buildCodexPrompt(input: TurnExecutionInput): string {
  const parts: string[] = [];
  if (!input.resumeSessionId) {
    parts.push(
      `[ROLE CONTEXT]\n${input.desk.systemRolePrompt}\nWhenever you generate or export any image/chart/document/file (.png, .jpg, .svg, .pdf, .xlsx, .docx, .csv, .html...), include its Markdown link ![caption](absolute_path) for images or [filename](file:///absolute_path) for files in your response so Agent Studio can display live previews and quick-open actions.`,
    );
  }
  if (input.contextCapsule) {
    parts.push(input.contextCapsule);
  }
  parts.push(
    input.resumeSessionId
      ? `[FOLLOW-UP / STEER INSTRUCTION]\n${input.prompt}`
      : `[COMMANDER TASK]\n${input.prompt}`,
  );
  return parts.join('\n\n');
}

export function buildCodexArgs(input: TurnExecutionInput): string[] {
  const isReadOnly = input.isolationMode === 'direct-readonly';
  const sandboxMode = isReadOnly ? 'read-only' : 'workspace-write';
  const allowFullTools = !isReadOnly && input.fullApproval !== false;
  const modelArgs = input.model ? ['-m', input.model] : [];
  const effortArgs = input.effort ? ['-c', `model_reasoning_effort="${input.effort}"`] : [];
  const approvalArgs = allowFullTools ? ['-c', 'approval_policy="never"'] : [];
  const imageArgs = input.imageFilePaths.flatMap((filePath) => ['-i', filePath]);

  // Verified against codex-cli 0.174: `codex exec resume` does NOT accept -C, -s, or --trust flags.
  if (input.resumeSessionId) {
    return [
      'exec',
      'resume',
      '--json',
      '--skip-git-repo-check',
      ...modelArgs,
      ...effortArgs,
      ...approvalArgs,
      '-c',
      `sandbox_mode="${sandboxMode}"`,
      ...imageArgs,
      input.resumeSessionId,
      '-',
    ];
  }

  return [
    'exec',
    '--json',
    '--skip-git-repo-check',
    ...(allowFullTools ? ['--trust'] : []),
    '-C',
    input.workingDirectory,
    '-s',
    sandboxMode,
    ...modelArgs,
    ...effortArgs,
    ...approvalArgs,
    ...imageArgs,
    '-',
  ];
}

export class CodexRuntimeAdapter implements AgentRuntimeAdapter {
  startTurn(input: TurnExecutionInput): ActiveAdapterRun {
    if (input.dryRun) {
      return runSimulatedDryRun(input, 'Codex');
    }

    const codexBin = discoverCodexBinary();
    if (!codexBin) {
      throw new Error(
        'Không tìm thấy codex.exe trên máy. Hãy đặt biến môi trường CODEX_BIN hoặc bật chế độ Mô phỏng (Dry-run).',
      );
    }

    const args = buildCodexArgs(input);
    const promptText = buildCodexPrompt(input);

    let capturedSessionId: string | null = input.resumeSessionId;
    let lastAgentMessage = '';
    const stderrChunks: string[] = [];
    let wasInterrupted = false;

    const proc = spawnStreamingProcess({
      executable: codexBin,
      args,
      cwd: input.workingDirectory,
      stdinText: promptText,
      onStdoutLine: (line) => {
        const event = parseCodexJsonLine(line);
        if (!event) {
          return;
        }
        if (event.sessionThreadId) {
          capturedSessionId = event.sessionThreadId;
        }
        if (event.kind === 'message' && event.detail) {
          lastAgentMessage = event.detail;
        }
        input.onEvent(event);
      },
      onStderrLine: (line) => {
        const clean = line.trim();
        if (!clean) {
          return;
        }
        stderrChunks.push(clean);
      },
    });

    const completion: Promise<TurnCompletionResult> = proc.waitForExit.then(({ code }) => {
      if (wasInterrupted) {
        return {
          finalSummary: lastAgentMessage || 'Đã ngắt lượt chạy Codex theo lệnh chỉ huy.',
          sessionThreadId: capturedSessionId,
        };
      }
      if (code !== 0) {
        const errTail = stderrChunks.slice(-6).join('\n') || `Codex kết thúc với mã lỗi ${code}`;
        throw new Error(errTail);
      }
      return {
        finalSummary: lastAgentMessage || 'Codex đã hoàn thành nhiệm vụ.',
        sessionThreadId: capturedSessionId,
      };
    });

    return {
      completion,
      interrupt: async (forceImmediate?: boolean) => {
        wasInterrupted = true;
        await proc.interrupt(forceImmediate);
      },
    };
  }
}
