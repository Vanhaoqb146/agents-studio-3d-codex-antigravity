import type {
  CrossReviewPayload,
  DeskId,
  ServerWsMessage,
  TaskRecord,
} from '@agent-studio/shared';
import type { DeskRegistry } from '../domain/deskRegistry.ts';
import type { GitWorkspaceService } from '../git/gitWorkspaceService.ts';
import type { StudioRepository } from '../persistence/studioRepository.ts';
import type { TaskExecutionRunner } from './taskRunner.ts';

export class WorktreeReviewCoordinator {
  private readonly repo: StudioRepository;
  private readonly gitService: GitWorkspaceService;
  private readonly desks: DeskRegistry;
  private readonly runner: TaskExecutionRunner;
  private readonly emit: (msg: ServerWsMessage) => void;

  constructor(params: {
    repo: StudioRepository;
    gitService: GitWorkspaceService;
    desks: DeskRegistry;
    runner: TaskExecutionRunner;
    emit: (msg: ServerWsMessage) => void;
  }) {
    this.repo = params.repo;
    this.gitService = params.gitService;
    this.desks = params.desks;
    this.runner = params.runner;
    this.emit = params.emit;
  }

  buildCrossReviewBrief(
    sourceTaskId: string,
    payload: CrossReviewPayload = {},
  ): { source: TaskRecord; reviewerDeskId: DeskId; reviewBrief: string } {
    const source = this.repo.getTaskById(sourceTaskId);
    if (!source) {
      throw new Error('Không tìm thấy task nguồn để gửi Review.');
    }
    const reviewerDeskId: DeskId = payload.reviewerDeskId ?? 'codex-qa';
    const refreshedGit = this.gitService.refreshGitSummary(source.gitSummary);
    const diffText = this.gitService.readUnifiedDiff(refreshedGit, 32_000);
    const editSummaries = this.repo
      .listTaskEvents(source.id, 120)
      .filter((ev) => ev.kind === 'edit')
      .map((ev) => `- ${ev.summary}`);

    const scopeGuidance = diffText
      ? `Unified Git Diff hiện tại:\n\`\`\`diff\n${diffText}\n\`\`\``
      : editSummaries.length > 0
        ? `Thư mục chưa bật Git diff, nhưng phiên nguồn đã ghi nhận các thao tác sửa file sau:\n${editSummaries.join('\n')}\nHãy tập trung soi kỹ đúng các file vừa sửa và vùng khớp nối trực tiếp.`
        : 'Phiên nguồn chỉ trao đổi/khảo sát và CHƯA ghi nhận chỉnh sửa file nào (không có git diff). Hãy kiểm tra nhanh tính chính xác của kết quả trả lời bên dưới trong phạm vi hẹp, KHÔNG cày quét toàn bộ kho code trừ khi yêu cầu gốc đòi hỏi.';

    const reviewBrief = [
      `Hãy thực hiện QA & Integration Review cho task "${source.title}" (từ bàn ${source.deskId}).`,
      `Yêu cầu gốc:\n${source.prompt}`,
      source.lastOutputSummary
        ? `Kết quả / trả lời gần nhất của bàn ${source.deskId}:\n${source.lastOutputSummary.slice(0, 1800)}`
        : '',
      payload.extraFocus ? `Trọng tâm cần soi kỹ thêm: ${payload.extraFocus}` : '',
      `Thư mục kiểm tra: ${refreshedGit.workingDirectory}`,
      scopeGuidance,
    ]
      .filter(Boolean)
      .join('\n\n');

    return { source, reviewerDeskId, reviewBrief };
  }

  getTaskDiff(taskId: string): { task: TaskRecord; diff: string } {
    const task = this.repo.getTaskById(taskId);
    if (!task) {
      throw new Error('Không tìm thấy task.');
    }
    const refreshedGit = this.gitService.refreshGitSummary(task.gitSummary);
    const updatedTask: TaskRecord = {
      ...task,
      gitSummary: refreshedGit,
      updatedAt: new Date().toISOString(),
    };
    this.repo.updateTask(updatedTask);
    return { task: updatedTask, diff: this.gitService.readUnifiedDiff(refreshedGit) };
  }

  discardTaskWorktree(taskId: string): TaskRecord {
    if (this.runner.isTaskRunning(taskId)) {
      throw new Error('Task đang chạy — hãy bấm NGẮT NGAY trước khi hủy nhánh Worktree.');
    }
    const task = this.repo.getTaskById(taskId);
    if (!task) {
      throw new Error('Không tìm thấy task.');
    }
    this.gitService.discardTaskWorktree(task.workspacePath, task.gitSummary);
    const updated: TaskRecord = {
      ...task,
      status: 'discarded',
      lastOutputSummary: 'Đã hủy bỏ và dọn sạch nhánh Git Worktree tạm.',
      gitSummary: { ...task.gitSummary, changedFiles: [], diffStat: 'Đã hủy nhánh Worktree' },
      updatedAt: new Date().toISOString(),
    };
    this.repo.updateTask(updated);
    this.emit({ type: 'task.updated', payload: updated });
    this.desks.resetIfBoundToTask(task.deskId, task.id, task.workspaceId);
    return updated;
  }

  mergeTaskWorktree(taskId: string): { task: TaskRecord; mergeNote: string } {
    if (this.runner.isTaskRunning(taskId)) {
      throw new Error('Task đang chạy — không thể Merge khi tiến trình chưa dừng.');
    }
    const task = this.repo.getTaskById(taskId);
    if (!task) {
      throw new Error('Không tìm thấy task.');
    }
    const mergeNote = this.gitService.mergeTaskWorktree(
      task.workspacePath,
      task.gitSummary,
      task.title,
    );
    const updated: TaskRecord = {
      ...task,
      status: 'merged',
      lastOutputSummary: mergeNote,
      gitSummary: { ...task.gitSummary, changedFiles: [], diffStat: 'Đã Merge vào nhánh chính' },
      updatedAt: new Date().toISOString(),
    };
    this.repo.updateTask(updated);
    this.emit({ type: 'task.updated', payload: updated });
    this.desks.resetIfBoundToTask(task.deskId, task.id, task.workspaceId);
    return { task: updated, mergeNote };
  }

  waitForTaskSettled(
    taskId: string,
    timeoutMs: number,
    subscribe: (listener: (msg: ServerWsMessage) => void) => () => void,
  ): Promise<{ timedOut: boolean; task: TaskRecord }> {
    const existing = this.repo.getTaskById(taskId);
    if (!existing) {
      return Promise.reject(new Error(`Không tìm thấy task "${taskId}".`));
    }
    if (existing.status !== 'running' && !this.runner.isTaskRunning(taskId)) {
      return Promise.resolve({ timedOut: false, task: existing });
    }

    const boundedMs = Math.max(500, Math.min(timeoutMs, 300_000));
    return new Promise((resolve) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | null = null;

      const unsubscribe = subscribe((msg) => {
        if (settled || msg.type !== 'task.updated' || msg.payload.id !== taskId) {
          return;
        }
        if (msg.payload.status !== 'running') {
          settled = true;
          if (timer) {
            clearTimeout(timer);
          }
          unsubscribe();
          resolve({ timedOut: false, task: msg.payload });
        }
      });

      timer = setTimeout(() => {
        if (settled) {
          return;
        }
        settled = true;
        unsubscribe();
        const latest = this.repo.getTaskById(taskId) ?? existing;
        resolve({ timedOut: latest.status === 'running', task: latest });
      }, boundedMs);
    });
  }
}
