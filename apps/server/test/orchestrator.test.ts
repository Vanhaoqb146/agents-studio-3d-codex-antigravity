import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openStudioDatabase } from '../src/persistence/database.ts';
import { StudioRepository } from '../src/persistence/studioRepository.ts';
import { StudioOrchestrator } from '../src/application/studioOrchestrator.ts';

function initTempGitRepo(dir: string): void {
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir, windowsHide: true });
  execFileSync('git', ['config', 'user.email', 'studio@example.local'], {
    cwd: dir,
    windowsHide: true,
  });
  execFileSync('git', ['config', 'user.name', 'Studio Test'], { cwd: dir, windowsHide: true });
  fs.writeFileSync(path.join(dir, 'README.md'), '# Sample Repo\n', 'utf8');
  execFileSync('git', ['add', 'README.md'], { cwd: dir, windowsHide: true });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, windowsHide: true });
}

describe('StudioOrchestrator lifecycle: dispatch, worktree, interrupt, steer, cross-review, merge', () => {
  let tempRoot = '';
  let repoDir = '';

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-studio-test-'));
    repoDir = path.join(tempRoot, 'demo-project');
    fs.mkdirSync(repoDir, { recursive: true });
    initTempGitRepo(repoDir);
  });

  afterEach(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it('creates isolated worktree, supports instant interrupt, steer resume, cross-review, and merge', async () => {
    const db = openStudioDatabase(path.join(tempRoot, 'test.sqlite'));
    const repo = new StudioRepository(db);
    const orchestrator = new StudioOrchestrator({
      repo,
      defaultWorkspacePath: repoDir,
    });

    const snap0 = orchestrator.getSnapshot();
    expect(snap0.activeWorkspace?.name).toBe('demo-project');
    expect(snap0.activeWorkspace?.currentBranch).toBe('main');

    // 1. Dispatch task on isolated Git Worktree (Dry-Run mode)
    const task = orchestrator.createAndStartTask({
      workspaceId: snap0.activeWorkspace!.id,
      deskId: 'codex-logic',
      title: 'Tối ưu bộ tính toán giá',
      prompt: 'Tách module tính thuế và viết test biên.',
      isolationMode: 'worktree',
      dryRun: true,
    });

    expect(task.status).toBe('running');
    expect(task.gitSummary.worktreePath).toBeTruthy();
    expect(fs.existsSync(task.gitSummary.worktreePath!)).toBe(true);

    // Wait briefly so dry-run emits initial status, then INTERRUPT mid-flight!
    await new Promise((r) => setTimeout(r, 500));
    const interrupted = await orchestrator.interruptTask(task.id);
    expect(interrupted.status).toBe('interrupted');

    const deskAfterInterrupt = orchestrator
      .getSnapshot()
      .desks.find((d) => d.definition.id === 'codex-logic');
    expect(deskAfterInterrupt?.visualState).toBe('interrupted');

    // Simulate an edit inside the isolated worktree and verify main repo is untouched
    const worktreeFile = path.join(task.gitSummary.worktreePath!, 'pricing.ts');
    fs.writeFileSync(worktreeFile, 'export const TAX_RATE = 0.08;\n', 'utf8');
    expect(fs.existsSync(path.join(repoDir, 'pricing.ts'))).toBe(false);

    // Check unified diff extraction
    const diffRes = orchestrator.getTaskDiff(task.id);
    expect(diffRes.diff).toContain('pricing.ts');
    expect(diffRes.diff).toContain('TAX_RATE');

    // 2. Steer the interrupted task and wait until completion
    const steered = orchestrator.steerTask(task.id, {
      instruction: 'Giữ TAX_RATE = 0.08 và hoàn tất báo cáo.',
    });
    expect(steered.status).toBe('running');

    await new Promise((r) => setTimeout(r, 5800));
    const afterComplete = repo.getTaskById(task.id);
    expect(afterComplete?.status).toBe('completed');

    // 3. Send to Cross-Review on codex-qa desk
    const reviewTask = orchestrator.sendToCrossReview(task.id);
    expect(reviewTask.deskId).toBe('codex-qa');
    expect(reviewTask.sourceTaskId).toBe(task.id);
    expect(reviewTask.prompt).toContain('TAX_RATE');
    await orchestrator.interruptTask(reviewTask.id);

    // 4. Merge the isolated worktree back into main and verify main now has pricing.ts!
    const merged = orchestrator.mergeTaskWorktree(task.id);
    expect(merged.task.status).toBe('merged');
    expect(fs.existsSync(path.join(repoDir, 'pricing.ts'))).toBe(true);
    expect(fs.existsSync(task.gitSummary.worktreePath!)).toBe(false);

    await orchestrator.shutdown();
    db.close();
  }, 25_000);
});
