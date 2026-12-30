import type { DeskId, EngineId, IsolationMode, ReasoningEffort } from './desk.ts';

export type TaskStatus =
  | 'running'
  | 'interrupted'
  | 'completed'
  | 'failed'
  | 'discarded'
  | 'merged';

export interface ChangedFileEntry {
  readonly path: string;
  readonly status: 'modified' | 'added' | 'deleted' | 'renamed' | 'untracked';
}

export interface TaskGitSummary {
  readonly baseBranch: string;
  readonly taskBranch: string | null;
  readonly worktreePath: string | null;
  readonly workingDirectory: string;
  readonly changedFiles: readonly ChangedFileEntry[];
  readonly diffStat: string;
}

export interface PastedImageAttachment {
  readonly name: string;
  readonly dataUrl: string;
}

export interface TaskRecord {
  readonly id: string;
  readonly workspaceId: string;
  readonly workspacePath: string;
  readonly deskId: DeskId;
  readonly engine: EngineId;
  readonly title: string;
  readonly prompt: string;
  readonly isolationMode: IsolationMode;
  readonly model: string | null;
  readonly effort: ReasoningEffort | null;
  readonly status: TaskStatus;
  readonly sessionThreadId: string | null;
  readonly sourceTaskId: string | null;
  readonly lastOutputSummary: string;
  readonly errorMessage: string | null;
  readonly gitSummary: TaskGitSummary;
  readonly lockedTargetPaths: readonly string[];
  readonly conflictFiles: readonly string[];
  readonly attachedImages: readonly string[];
  readonly dryRun: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface WorkspaceRecord {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly currentBranch: string;
  readonly isGitRepo: boolean;
  readonly lastUsedAt: string;
}

export interface DirectoryBrowseEntry {
  readonly name: string;
  readonly path: string;
  readonly isGitRepo: boolean;
}

export interface DirectoryBrowseResult {
  readonly currentPath: string;
  readonly parentPath: string | null;
  readonly roots: readonly string[];
  readonly directories: readonly DirectoryBrowseEntry[];
}

export interface CreateTaskPayload {
  readonly workspaceId: string;
  readonly workspacePath?: string;
  readonly deskId: DeskId;
  readonly prompt: string;
  readonly title?: string;
  readonly isolationMode?: IsolationMode;
  readonly model?: string | null;
  readonly effort?: ReasoningEffort;
  readonly resumeThreadId?: string;
  readonly targetPaths?: readonly string[];
  readonly imageBase64List?: readonly PastedImageAttachment[];
  readonly injectSharedContext?: boolean;
  readonly fullApproval?: boolean;
  readonly autoOrchestrate?: boolean;
  readonly notifyWhenDone?: boolean;
  readonly dryRun?: boolean;
}

export interface SteerTaskPayload {
  readonly instruction: string;
  readonly model?: string | null;
  readonly effort?: ReasoningEffort;
  readonly imageBase64List?: readonly PastedImageAttachment[];
  readonly fullApproval?: boolean;
  readonly autoOrchestrate?: boolean;
}

export interface CrossReviewPayload {
  readonly reviewerDeskId?: DeskId;
  readonly extraFocus?: string;
}
