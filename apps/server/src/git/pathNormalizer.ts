import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DirectoryBrowseEntry, DirectoryBrowseResult } from '@agent-studio/shared';
import { PROJECT_ROOT } from '../config.ts';

export function normalizeUserFolderPath(rawInput: string): string {
  let cleaned = rawInput.trim();

  // Strip wrapping single, double, or smart quotes (e.g., Windows "Copy as path")
  while (
    cleaned.length >= 2 &&
    ((cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'")) ||
      (cleaned.startsWith('“') && cleaned.endsWith('”')))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  // Also strip stray leading/trailing quote if pasted partially
  cleaned = cleaned.replace(/^["'“”]+|["'“”]+$/g, '').trim();

  if (cleaned.toLowerCase().startsWith('file://')) {
    try {
      cleaned = fileURLToPath(cleaned);
    } catch {
      cleaned = decodeURIComponent(cleaned.replace(/^file:\/\/\/?/i, ''));
    }
  }

  if (!cleaned) {
    throw new Error('Đường dẫn thư mục không được để trống.');
  }

  return path.resolve(cleaned);
}

function detectAvailableRoots(): string[] {
  if (process.platform !== 'win32') {
    return ['/'];
  }
  const letters = ['C', 'D', 'E', 'F', 'G'];
  return letters
    .map((letter) => `${letter}:\\`)
    .filter((drivePath) => {
      try {
        return fs.existsSync(drivePath);
      } catch {
        return false;
      }
    });
}

export function browseLocalDirectories(rawTargetPath?: string): DirectoryBrowseResult {
  const defaultBrowseDir = path.dirname(PROJECT_ROOT);
  const currentPath =
    rawTargetPath && rawTargetPath.trim().length > 0
      ? normalizeUserFolderPath(rawTargetPath)
      : defaultBrowseDir;

  if (!fs.existsSync(currentPath) || !fs.statSync(currentPath).isDirectory()) {
    throw new Error(`Thư mục không tồn tại: ${currentPath}`);
  }

  const parsed = path.parse(currentPath);
  const parentCandidate = path.dirname(currentPath);
  const parentPath =
    parentCandidate && parentCandidate !== currentPath && currentPath !== parsed.root
      ? parentCandidate
      : null;

  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(currentPath, { withFileTypes: true });
  } catch {
    entries = [];
  }

  const directories: DirectoryBrowseEntry[] = entries
    .filter((entry) => {
      if (!entry.isDirectory()) {
        return false;
      }
      if (entry.name.startsWith('$') || entry.name === 'node_modules' || entry.name === '.git') {
        return false;
      }
      return !entry.name.startsWith('.');
    })
    .map((entry) => {
      const fullPath = path.join(currentPath, entry.name);
      let isGitRepo = false;
      try {
        isGitRepo = fs.existsSync(path.join(fullPath, '.git'));
      } catch {
        isGitRepo = false;
      }
      return {
        name: entry.name,
        path: fullPath,
        isGitRepo,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }));

  return {
    currentPath,
    parentPath,
    roots: detectAvailableRoots(),
    directories,
  };
}
