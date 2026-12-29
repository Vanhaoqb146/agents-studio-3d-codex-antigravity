import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type {
  ChangedFileEntry,
  DeskId,
  IsolationMode,
  TaskGitSummary,
} from '@agent-studio/shared';
import { normalizeUserFolderPath } from './pathNormalizer.ts';

function runGit(cwd: string, args: readonly string[], allowFailure = false): string {
  try {
    return execFileSync('git', [...args], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      maxBuffer: 8 * 1024 * 1024,
    }).trimEnd();
  } catch (err) {
    if (allowFailure) {
      return '';
    }
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Git command failed (git ${args.join(' ')}): ${message}`);
  }
}

function ensureStudioExcluded(repoRoot: string): void {
  const gitDirRaw = runGit(repoRoot, ['rev-parse', '--git-common-dir'], true);
  if (!gitDirRaw) {
    return;
  }
  const gitCommonDir = path.isAbsolute(gitDirRaw)
    ? gitDirRaw
    : path.resolve(repoRoot, gitDirRaw);
  const excludeFile = path.join(gitCommonDir, 'info', 'exclude');
  try {
    fs.mkdirSync(path.dirname(excludeFile), { recursive: true });
    const existing = fs.existsSync(excludeFile) ? fs.readFileSync(excludeFile, 'utf8') : '';
    if (!existing.split(/\r?\n/).includes('.agent-studio/')) {
      const prefix = existing.length > 0 && !existing.endsWith('\n') ? '\n' : '';
      fs.appendFileSync(excludeFile, `${prefix}.agent-studio/\n`, 'utf8');
    }
  } catch {
    // Non-fatal if git info/exclude is read-only
  }
}

function parsePorcelainStatus(porcelainOutput: string): ChangedFileEntry[] {
  if (!porcelainOutput.trim()) {
    return [];
  }
  return porcelainOutput
    .split(/\r?\n/)
    .filter((line) => line.trim().length >= 3)
    .filter((line) => !line.slice(3).trim().startsWith('.agent-studio'))
    .map((line): ChangedFileEntry => {
      const code = line.slice(0, 2);
      const rawPath = line.slice(3).trim();
      if (code === '??') {
        return { path: rawPath, status: 'untracked' };
      }
      if (code.includes('A')) {
        return { path: rawPath, status: 'added' };
      }
      if (code.includes('D')) {
        return { path: rawPath, status: 'deleted' };
      }
      if (code.includes('R')) {
        return { path: rawPath, status: 'renamed' };
      }
      return { path: rawPath, status: 'modified' };
    });
}

export class GitWorkspaceService {
  inspectDirectory(rawPath: string): {
    resolvedPath: string;
    name: string;
    isGitRepo: boolean;
    currentBranch: string;
  } {
    const resolvedPath = normalizeUserFolderPath(rawPath);
    if (!fs.existsSync(resolvedPath) || !fs.statSync(resolvedPath).isDirectory()) {
      throw new Error(`Thư mục không tồn tại: ${resolvedPath}`);
    }

    const insideWorkTree = runGit(resolvedPath, ['rev-parse', '--is-inside-work-tree'], true);
    const isGitRepo = insideWorkTree === 'true';
    if (!isGitRepo) {
      return {
        resolvedPath,
        name: path.basename(resolvedPath),
        isGitRepo: false,
        currentBranch: 'non-git',
      };
    }

    const symbolicBranch = runGit(resolvedPath, ['symbolic-ref', '--short', 'HEAD'], true);
    const currentBranch =
      symbolicBranch || runGit(resolvedPath, ['rev-parse', '--short', 'HEAD'], true) || 'main';

    return {
      resolvedPath,
      name: path.basename(resolvedPath),
      isGitRepo: true,
      currentBranch,
    };
  }

  prepareTaskWorkspace(params: {
    workspacePath: string;
    baseBranch: string;
    isGitRepo: boolean;
    deskId: DeskId;
    taskId: string;
    isolationMode: IsolationMode;
  }): TaskGitSummary {
    const { workspacePath, baseBranch, isGitRepo, deskId, taskId, isolationMode } = params;

    if (!isGitRepo || isolationMode !== 'worktree') {
      return this.refreshGitSummary({
        baseBranch,
        taskBranch: null,
        worktreePath: null,
        workingDirectory: workspacePath,
        isGitRepo,
      });
    }

    const hasHeadCommit = Boolean(runGit(workspacePath, ['rev-parse', '--verify', 'HEAD'], true));
    if (!hasHeadCommit) {
      return this.refreshGitSummary({
        baseBranch,
        taskBranch: null,
        worktreePath: null,
        workingDirectory: workspacePath,
        isGitRepo,
      });
    }

    ensureStudioExcluded(workspacePath);
    const shortId = taskId.slice(0, 8);
    const taskBranch = `studio/${deskId}/${shortId}`;
    const worktreePath = path.join(
      workspacePath,
      '.agent-studio',
      'worktrees',
      `${deskId}-${shortId}`,
    );

    fs.mkdirSync(path.dirname(worktreePath), { recursive: true });
    runGit(workspacePath, ['worktree', 'add', '-b', taskBranch, worktreePath, 'HEAD']);

    return this.refreshGitSummary({
      baseBranch,
      taskBranch,
      worktreePath,
      workingDirectory: worktreePath,
      isGitRepo: true,
    });
  }

  refreshGitSummary(params: {
    baseBranch: string;
    taskBranch: string | null;
    worktreePath: string | null;
    workingDirectory: string;
    isGitRepo?: boolean;
  }): TaskGitSummary {
    const { baseBranch, taskBranch, worktreePath, workingDirectory } = params;
    if (!fs.existsSync(workingDirectory)) {
      return {
        baseBranch,
        taskBranch,
        worktreePath,
        workingDirectory,
        changedFiles: [],
        diffStat: 'Worktree đã được dọn dẹp',
      };
    }

    const isGit =
      params.isGitRepo ??
      runGit(workingDirectory, ['rev-parse', '--is-inside-work-tree'], true) === 'true';

    if (!isGit) {
      return {
        baseBranch,
        taskBranch,
        worktreePath,
        workingDirectory,
        changedFiles: [],
        diffStat: 'Thư mục chưa khởi tạo Git',
      };
    }

    const porcelain = runGit(workingDirectory, ['status', '--porcelain'], true);
    const changedFiles = parsePorcelainStatus(porcelain);
    const diffTarget = taskBranch ? baseBranch : 'HEAD';
    const diffStat =
      runGit(workingDirectory, ['diff', '--shortstat', diffTarget], true) ||
      (changedFiles.length > 0 ? `${changedFiles.length} file thay đổi` : 'Chưa có thay đổi file');

    return {
      baseBranch,
      taskBranch,
      worktreePath,
      workingDirectory,
      changedFiles,
      diffStat,
    };
  }

  readUnifiedDiff(summary: TaskGitSummary, maxChars = 90_000): string {
    if (!fs.existsSync(summary.workingDirectory)) {
      return '';
    }
    const isGit =
      runGit(summary.workingDirectory, ['rev-parse', '--is-inside-work-tree'], true) === 'true';
    if (!isGit) {
      return 'Thư mục hiện tại không phải Git repository nên không có git diff.';
    }

    const target = summary.taskBranch ? summary.baseBranch : 'HEAD';
    let diffText = runGit(summary.workingDirectory, ['diff', target], true);
    if (!diffText) {
      diffText = runGit(summary.workingDirectory, ['diff'], true);
    }

    const untracked = summary.changedFiles.filter((file) => file.status === 'untracked');
    const previews: string[] = [];
    for (const entry of untracked.slice(0, 8)) {
      const fullPath = path.join(summary.workingDirectory, entry.path);
      try {
        if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
          const content = fs.readFileSync(fullPath, 'utf8').slice(0, 4000);
          previews.push(`--- /dev/null\n+++ b/${entry.path}\n${content}`);
        }
      } catch {
        // Binary or inaccessible file
      }
    }

    const combined = [diffText, ...previews].filter(Boolean).join('\n\n');
    if (combined.length <= maxChars) {
      return combined;
    }
    return `${combined.slice(0, maxChars)}\n\n... [Diff đã được cắt gọn để giữ giao diện mượt]`;
  }

  discardTaskWorktree(workspacePath: string, summary: TaskGitSummary): void {
    if (!summary.worktreePath) {
      throw new Error('Task này không chạy trên Git Worktree riêng nên không thể xóa nhánh tạm.');
    }
    if (fs.existsSync(summary.worktreePath)) {
      runGit(workspacePath, ['worktree', 'remove', '--force', summary.worktreePath], true);
      if (fs.existsSync(summary.worktreePath)) {
        fs.rmSync(summary.worktreePath, { recursive: true, force: true });
      }
    }
    runGit(workspacePath, ['worktree', 'prune'], true);
    if (summary.taskBranch) {
      runGit(workspacePath, ['branch', '-D', summary.taskBranch], true);
    }
  }

  mergeTaskWorktree(workspacePath: string, summary: TaskGitSummary, taskTitle: string): string {
    if (!summary.worktreePath || !summary.taskBranch) {
      throw new Error('Task không có nhánh Git Worktree riêng để Merge.');
    }
    if (!fs.existsSync(summary.worktreePath)) {
      throw new Error('Không tìm thấy thư mục Worktree trên ổ đĩa.');
    }

    const worktreeStatus = runGit(summary.worktreePath, ['status', '--porcelain'], true);
    if (worktreeStatus.trim().length > 0) {
      runGit(summary.worktreePath, ['add', '-A']);
      runGit(summary.worktreePath, ['commit', '-m', `studio: ${taskTitle}`]);
    }

    const commitsAhead = runGit(
      workspacePath,
      ['rev-list', '--count', `${summary.baseBranch}..${summary.taskBranch}`],
      true,
    );
    if (commitsAhead === '0') {
      this.discardTaskWorktree(workspacePath, summary);
      return 'Không có thay đổi mới nào cần Merge; đã dọn sạch Worktree.';
    }

    try {
      const output = runGit(workspacePath, [
        'merge',
        '--no-ff',
        '-m',
        `Merge ${summary.taskBranch}: ${taskTitle}`,
        summary.taskBranch,
      ]);
      this.discardTaskWorktree(workspacePath, summary);
      return output || `Đã merge ${summary.taskBranch} vào nhánh chính thành công.`;
    } catch (err) {
      runGit(workspacePath, ['merge', '--abort'], true);
      const reason = err instanceof Error ? err.message : String(err);
      throw new Error(
        `Phát hiện xung đột khi Merge vào nhánh chính (đã tự động abort an toàn, Worktree vẫn được giữ nguyên): ${reason}`,
      );
    }
  }
}
