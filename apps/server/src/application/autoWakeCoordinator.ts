import type { DeskId, TaskRecord } from '@agent-studio/shared';
import type { StudioRepository } from '../persistence/studioRepository.ts';
import type { TaskExecutionRunner } from './taskRunner.ts';

export interface AutoWakeBinding {
  readonly codexTaskId: string;
  readonly targetTaskId: string;
  readonly targetDeskId: DeskId;
  readonly workspaceId: string;
}

/**
 * Coordinates zero-token asynchronous handoffs from completed Codex tasks back
 * to the originating Antigravity Lead session without polling loops.
 */
export class AutoWakeCoordinator {
  private readonly bindings = new Map<string, AutoWakeBinding>();
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

  armForWorkspace(
    codexTaskId: string,
    workspaceId: string,
    repo: StudioRepository,
    preferredTargetTaskId?: string | null,
  ): AutoWakeBinding | null {
    const agyTask = preferredTargetTaskId
      ? repo.getTaskById(preferredTargetTaskId)
      : repo
          .listTasks(workspaceId, 20)
          .find((t) => t.deskId === 'agy-lead' && (t.status === 'running' || t.status === 'completed'));

    if (!agyTask || agyTask.id === codexTaskId) {
      return null;
    }

    const binding: AutoWakeBinding = {
      codexTaskId,
      targetTaskId: agyTask.id,
      targetDeskId: 'agy-lead',
      workspaceId,
    };
    this.bindings.set(codexTaskId, binding);
    return binding;
  }

  hasBinding(codexTaskId: string): boolean {
    return this.bindings.has(codexTaskId);
  }

  handleTaskSettled(
    settledTask: TaskRecord,
    deps: {
      repo: StudioRepository;
      runner: TaskExecutionRunner;
      steerTask: (
        taskId: string,
        payload: { instruction: string; autoOrchestrate?: boolean; fullApproval?: boolean },
      ) => void;
    },
  ): void {
    const binding = this.bindings.get(settledTask.id);
    if (!binding) {
      return;
    }
    this.bindings.delete(settledTask.id);

    if (settledTask.status === 'interrupted') {
      return;
    }

    const attemptWake = (attemptsLeft: number) => {
      const target = deps.repo.getTaskById(binding.targetTaskId);
      if (!target) {
        return;
      }
      if (deps.runner.isDeskBusy(binding.targetDeskId, binding.workspaceId)) {
        if (attemptsLeft <= 0) {
          return;
        }
        const timer = setTimeout(() => {
          this.timers.delete(timer);
          attemptWake(attemptsLeft - 1);
        }, 1500);
        this.timers.add(timer);
        return;
      }

      const changedList = settledTask.gitSummary.changedFiles
        .slice(0, 20)
        .map((f) => `- ${f.path} (${f.status})`)
        .join('\n');
      const statusText =
        settledTask.status === 'completed'
          ? 'ĐÃ HOÀN THÀNH'
          : `KẾT THÚC VỚI TRẠNG THÁI "${settledTask.status.toUpperCase()}"`;

      const handoffInstruction = [
        `[AUTO-WAKE TỪ VĂN PHÒNG AGENTS — KHÔNG TỐN TOKEN CHỜ]`,
        `Bàn "${settledTask.deskId}" (${settledTask.title}) ${statusText}.`,
        settledTask.lastOutputSummary
          ? `Tóm tắt từ Codex:\n${settledTask.lastOutputSummary}`
          : null,
        settledTask.errorMessage ? `Lỗi ghi nhận:\n${settledTask.errorMessage}` : null,
        changedList ? `File thay đổi:\n${changedList}` : null,
        `Hãy đọc nhanh các thay đổi liên quan nếu cần, khớp nối với phần của bạn và báo cáo kết quả cho Anh Chỉ Huy.`,
      ]
        .filter((part): part is string => Boolean(part))
        .join('\n\n');

      try {
        deps.steerTask(target.id, {
          instruction: handoffInstruction,
          autoOrchestrate: false,
          fullApproval: true,
        });
      } catch {
        // Ignore if desk became busy concurrently or workspace disappeared
      }
    };

    const initialTimer = setTimeout(() => {
      this.timers.delete(initialTimer);
      attemptWake(40);
    }, 350);
    this.timers.add(initialTimer);
  }

  dispose(): void {
    for (const timer of this.timers) {
      clearTimeout(timer);
    }
    this.timers.clear();
    this.bindings.clear();
  }
}
