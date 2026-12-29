import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type {
  AgentActivityKind,
  BinaryHealthStatus,
  DeskDefinition,
  DeskVisualState,
  IsolationMode,
  ReasoningEffort,
  RuntimeHealthReport,
} from '@agent-studio/shared';
import {
  discoverAgyBinary,
  discoverAntigravityBrainDir,
  discoverCodexBinary,
} from '../config.ts';

export interface NormalizedTurnEvent {
  readonly kind: AgentActivityKind;
  readonly visualState: DeskVisualState;
  readonly summary: string;
  readonly detail: string | null;
  readonly sessionThreadId?: string;
  readonly touchedFiles?: readonly string[];
  readonly streamKey?: string;
  readonly mergeMode?: 'append_text' | 'replace';
}

export interface TurnExecutionInput {
  readonly taskId: string;
  readonly desk: DeskDefinition;
  readonly prompt: string;
  readonly workingDirectory: string;
  readonly isolationMode: IsolationMode;
  readonly model: string | null;
  readonly effort: ReasoningEffort | null;
  readonly contextCapsule: string | null;
  readonly imageFilePaths: readonly string[];
  readonly resumeSessionId: string | null;
  readonly fullApproval?: boolean;
  readonly autoOrchestrate?: boolean;
  readonly dryRun: boolean;
  readonly onEvent: (event: NormalizedTurnEvent) => void;
}

export interface TurnCompletionResult {
  readonly finalSummary: string;
  readonly sessionThreadId: string | null;
}

export interface ActiveAdapterRun {
  readonly completion: Promise<TurnCompletionResult>;
  interrupt: (forceImmediate?: boolean) => Promise<void>;
}

export interface AgentRuntimeAdapter {
  startTurn(input: TurnExecutionInput): ActiveAdapterRun;
}

function readBinaryVersion(binaryPath: string | null, args = ['--version']): string | null {
  if (!binaryPath) {
    return null;
  }
  try {
    const out = execFileSync(binaryPath, args, {
      encoding: 'utf8',
      timeout: 4000,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    return out.split(/\r?\n/)[0] ?? out;
  } catch {
    return null;
  }
}

export function inspectRuntimeHealth(): RuntimeHealthReport {
  const checkedAt = new Date().toISOString();

  let gitVersion: string | null = null;
  try {
    gitVersion = execFileSync('git', ['--version'], {
      encoding: 'utf8',
      timeout: 3000,
      windowsHide: true,
    }).trim();
  } catch {
    gitVersion = null;
  }

  const git: BinaryHealthStatus = {
    available: Boolean(gitVersion),
    binaryPath: gitVersion ? 'git' : null,
    version: gitVersion,
    authenticated: Boolean(gitVersion),
    note: gitVersion ? 'Sẵn sàng tạo Git Worktree & Diff' : 'Chưa tìm thấy Git trong PATH',
  };

  const codexBin = discoverCodexBinary();
  const codexVersion = readBinaryVersion(codexBin);
  const codexAuthFile = path.join(os.homedir(), '.codex', 'auth.json');
  const hasCodexAuth = fs.existsSync(codexAuthFile);

  const codex: BinaryHealthStatus = {
    available: Boolean(codexBin && codexVersion),
    binaryPath: codexBin,
    version: codexVersion,
    authenticated: hasCodexAuth,
    note:
      codexBin && codexVersion
        ? hasCodexAuth
          ? 'Đã kết nối Codex CLI & tài khoản local sẵn có'
          : 'Đã thấy codex.exe nhưng chưa đăng nhập (~/.codex/auth.json)'
        : 'Không tìm thấy codex.exe trên máy',
  };

  const agyBin = discoverAgyBinary();
  const agyVersion = readBinaryVersion(agyBin);
  const brainDir = discoverAntigravityBrainDir();

  const antigravityCli: BinaryHealthStatus = {
    available: Boolean(agyBin && agyVersion),
    binaryPath: agyBin,
    version: agyVersion,
    authenticated: Boolean(agyBin && brainDir),
    note:
      agyBin && agyVersion
        ? 'Đã kết nối Antigravity CLI (dùng chung tài khoản App)'
        : 'Chưa cài agy CLI headless (có thể chạy chế độ Mô phỏng hoặc cài 1 dòng lệnh chính chủ)',
  };

  let transcriptCount = 0;
  if (brainDir) {
    try {
      transcriptCount = fs
        .readdirSync(brainDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory()).length;
    } catch {
      transcriptCount = 0;
    }
  }

  return {
    checkedAt,
    git,
    codex,
    antigravityCli,
    antigravityAppBridge: {
      available: Boolean(brainDir),
      brainPath: brainDir,
      activeTranscriptCount: transcriptCount,
      note: brainDir
        ? `Đang kết nối cầu nối Antigravity Desktop (${transcriptCount} phiên lưu trữ)`
        : 'Chưa phát hiện thư mục dữ liệu Antigravity Desktop',
    },
  };
}
