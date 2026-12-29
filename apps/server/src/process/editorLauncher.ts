import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { normalizeUserFolderPath } from '../git/pathNormalizer.ts';
import { LocalFileAccessDeniedError } from './localFileGateway.ts';

function normalizeDirForMatch(targetPath: string): string {
  const clean = path.resolve(targetPath).replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? clean.toLowerCase() : clean;
}

export function validateRegisteredWorkspaceDirectory(
  targetPath: string,
  allowedWorkspaceRoots: readonly string[],
): string {
  const cleaned = normalizeUserFolderPath(targetPath);
  if (!cleaned || !fs.existsSync(cleaned)) {
    throw new Error(`Thư mục không tồn tại: ${targetPath}`);
  }

  const realTarget = fs.realpathSync(cleaned);
  const stat = fs.statSync(realTarget);
  if (!stat.isDirectory()) {
    throw new LocalFileAccessDeniedError(
      'Endpoint mở workspace chỉ cho phép mở thư mục dự án, từ chối mở file lẻ.',
    );
  }

  const normalizedAllowedRoots = allowedWorkspaceRoots
    .map((root) => {
      try {
        return fs.existsSync(root)
          ? normalizeDirForMatch(fs.realpathSync(root))
          : normalizeDirForMatch(root);
      } catch {
        return normalizeDirForMatch(root);
      }
    })
    .filter((r) => r.length > 0);

  const normTarget = normalizeDirForMatch(realTarget);
  const isInsideRegisteredWorkspace = normalizedAllowedRoots.some(
    (root) => normTarget === root || normTarget.startsWith(`${root}${path.sep}`),
  );

  if (!isInsideRegisteredWorkspace) {
    throw new LocalFileAccessDeniedError(
      'Từ chối mở thư mục nằm ngoài danh sách Dự án đã đăng ký.',
    );
  }

  return realTarget;
}

export function openInExternalTarget(
  targetPath: string,
  target: 'explorer' | 'vscode',
  allowedWorkspaceRoots: readonly string[],
): string {
  const safeDir = validateRegisteredWorkspaceDirectory(targetPath, allowedWorkspaceRoots);

  if (process.platform !== 'win32') {
    throw new Error('Tính năng mở Explorer/VS Code nhanh hiện tối ưu cho Windows.');
  }

  if (target === 'explorer') {
    const proc = spawn('explorer.exe', [safeDir], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    });
    proc.unref();
    return safeDir;
  }

  const proc = spawn('cmd.exe', ['/c', 'code', safeDir], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  proc.unref();
  return safeDir;
}
