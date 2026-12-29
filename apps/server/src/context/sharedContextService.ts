import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  DeskId,
  HandoffEntry,
  PastedImageAttachment,
  PublishContextPayload,
  SharedContextSnapshot,
} from '@agent-studio/shared';

interface PersistedContextState {
  lockedZones: Record<DeskId, string[]>;
  recentHandoffs: HandoffEntry[];
  updatedAt: string;
}

const EMPTY_LOCKED_ZONES: Record<DeskId, string[]> = {
  'agy-lead': [],
  'codex-logic': [],
  'codex-qa': [],
};

function normalizeRelPath(inputPath: string, workspacePath?: string): string {
  let clean = inputPath.trim();
  if (workspacePath && path.isAbsolute(clean)) {
    const rel = path.relative(workspacePath, clean);
    if (!rel.startsWith('..')) {
      clean = rel;
    }
  }
  return clean
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/\/\*\*$/, '')
    .replace(/\/\*$/, '')
    .replace(/\/+$/, '')
    .toLowerCase();
}

function generateAutoProjectMap(workspacePath: string): string {
  const lines: string[] = [`# Project Map — ${path.basename(workspacePath)}`];

  const pkgPath = path.join(workspacePath, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        name?: string;
        workspaces?: string[];
        scripts?: Record<string, string>;
        dependencies?: Record<string, string>;
      };
      lines.push(`- Stack: Node.js / TypeScript (${pkg.name ?? path.basename(workspacePath)})`);
      if (pkg.workspaces?.length) {
        lines.push(`- Workspaces: ${pkg.workspaces.join(', ')}`);
      }
      const scriptNames = Object.keys(pkg.scripts ?? {}).slice(0, 8);
      if (scriptNames.length > 0) {
        lines.push(`- Scripts: ${scriptNames.join(', ')}`);
      }
      const deps = Object.keys(pkg.dependencies ?? {}).slice(0, 10);
      if (deps.length > 0) {
        lines.push(`- Key deps: ${deps.join(', ')}`);
      }
    } catch {
      // Ignore invalid package.json
    }
  } else if (fs.existsSync(path.join(workspacePath, 'pyproject.toml'))) {
    lines.push('- Stack: Python (pyproject.toml)');
  }

  lines.push('\n## Structure (depth 2)');
  const skip = new Set(['node_modules', '.git', 'dist', '.agent-studio', '.next', '__pycache__']);
  try {
    const topEntries = fs
      .readdirSync(workspacePath, { withFileTypes: true })
      .filter((e) => !skip.has(e.name) && !e.name.startsWith('.'))
      .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))
      .slice(0, 16);

    for (const entry of topEntries) {
      if (entry.isDirectory()) {
        lines.push(`- ${entry.name}/`);
        try {
          const children = fs
            .readdirSync(path.join(workspacePath, entry.name), { withFileTypes: true })
            .filter((c) => !skip.has(c.name) && !c.name.startsWith('.'))
            .slice(0, 8)
            .map((c) => (c.isDirectory() ? `${c.name}/` : c.name));
          if (children.length > 0) {
            lines.push(`  - ${children.join(', ')}`);
          }
        } catch {
          // Skip unreadable subdirectory
        }
      } else {
        lines.push(`- ${entry.name}`);
      }
    }
  } catch {
    lines.push('- (Không đọc được cây thư mục)');
  }

  return lines.slice(0, 50).join('\n');
}

function ensureGitExclude(workspacePath: string): void {
  const gitDir = path.join(workspacePath, '.git');
  if (!fs.existsSync(gitDir) || !fs.statSync(gitDir).isDirectory()) {
    return;
  }
  const excludeFile = path.join(gitDir, 'info', 'exclude');
  try {
    fs.mkdirSync(path.dirname(excludeFile), { recursive: true });
    const existing = fs.existsSync(excludeFile) ? fs.readFileSync(excludeFile, 'utf8') : '';
    if (!existing.split(/\r?\n/).includes('.agent-studio/')) {
      const prefix = existing.length > 0 && !existing.endsWith('\n') ? '\n' : '';
      fs.appendFileSync(excludeFile, `${prefix}.agent-studio/\n`, 'utf8');
    }
  } catch {
    // Non-fatal
  }
}

export class SharedContextService {
  private getContextDir(workspacePath: string): string {
    return path.join(workspacePath, '.agent-studio', 'context');
  }

  private ensureInitialized(workspacePath: string): string {
    const dir = this.getContextDir(workspacePath);
    fs.mkdirSync(dir, { recursive: true });
    ensureGitExclude(workspacePath);

    const mapFile = path.join(dir, 'project-map.md');
    if (!fs.existsSync(mapFile)) {
      fs.writeFileSync(mapFile, generateAutoProjectMap(workspacePath), 'utf8');
    }
    const contractsFile = path.join(dir, 'active-contracts.md');
    if (!fs.existsSync(contractsFile)) {
      fs.writeFileSync(
        contractsFile,
        '# Active Contracts & Decisions\n\n(Chưa có hợp đồng API/Type nào được ghim — cập nhật từ Antigravity hoặc nút Ngữ cảnh Chung.)\n',
        'utf8',
      );
    }
    const stateFile = path.join(dir, 'context-state.json');
    if (!fs.existsSync(stateFile)) {
      const initial: PersistedContextState = {
        lockedZones: { ...EMPTY_LOCKED_ZONES },
        recentHandoffs: [],
        updatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(stateFile, JSON.stringify(initial, null, 2), 'utf8');
    }
    return dir;
  }

  readSnapshot(workspacePath: string): SharedContextSnapshot {
    const dir = this.ensureInitialized(workspacePath);
    const projectMap = fs.readFileSync(path.join(dir, 'project-map.md'), 'utf8');
    const activeContracts = fs.readFileSync(path.join(dir, 'active-contracts.md'), 'utf8');

    let state: PersistedContextState = {
      lockedZones: { 'agy-lead': [], 'codex-logic': [], 'codex-qa': [] },
      recentHandoffs: [],
      updatedAt: new Date().toISOString(),
    };
    try {
      const parsed = JSON.parse(
        fs.readFileSync(path.join(dir, 'context-state.json'), 'utf8'),
      ) as Partial<PersistedContextState>;
      state = {
        lockedZones: {
          'agy-lead': parsed.lockedZones?.['agy-lead'] ?? [],
          'codex-logic': parsed.lockedZones?.['codex-logic'] ?? [],
          'codex-qa': parsed.lockedZones?.['codex-qa'] ?? [],
        },
        recentHandoffs: Array.isArray(parsed.recentHandoffs) ? parsed.recentHandoffs : [],
        updatedAt: parsed.updatedAt ?? new Date().toISOString(),
      };
    } catch {
      // Fallback to clean state
    }

    return {
      workspacePath,
      projectMap,
      activeContracts,
      lockedZones: state.lockedZones,
      recentHandoffs: state.recentHandoffs,
      updatedAt: state.updatedAt,
    };
  }

  publishUpdate(
    workspacePath: string,
    fromDeskId: DeskId,
    payload: PublishContextPayload,
  ): SharedContextSnapshot {
    const dir = this.ensureInitialized(workspacePath);
    const current = this.readSnapshot(workspacePath);

    if (typeof payload.projectMap === 'string' && payload.projectMap.trim().length > 0) {
      fs.writeFileSync(path.join(dir, 'project-map.md'), payload.projectMap.trim() + '\n', 'utf8');
    }
    if (typeof payload.apiContracts === 'string' && payload.apiContracts.trim().length > 0) {
      fs.writeFileSync(
        path.join(dir, 'active-contracts.md'),
        payload.apiContracts.trim() + '\n',
        'utf8',
      );
    }

    const now = new Date().toISOString();
    const nextLockedZones: Record<DeskId, string[]> = {
      'agy-lead': [...current.lockedZones['agy-lead']],
      'codex-logic': [...current.lockedZones['codex-logic']],
      'codex-qa': [...current.lockedZones['codex-qa']],
    };
    if (payload.lockedPaths !== undefined) {
      nextLockedZones[fromDeskId] = payload.lockedPaths
        .map((p) => p.trim())
        .filter((p) => p.length > 0);
    }

    const entry: HandoffEntry = {
      id: crypto.randomUUID(),
      fromDeskId,
      summary: payload.summary.trim(),
      apiContracts: payload.apiContracts?.trim() ?? '',
      touchedFiles: [...(payload.touchedFiles ?? [])],
      lockedPaths: [...nextLockedZones[fromDeskId]],
      createdAt: now,
    };

    const nextState: PersistedContextState = {
      lockedZones: nextLockedZones,
      recentHandoffs: [entry, ...current.recentHandoffs].slice(0, 12),
      updatedAt: now,
    };
    fs.writeFileSync(path.join(dir, 'context-state.json'), JSON.stringify(nextState, null, 2), 'utf8');

    return this.readSnapshot(workspacePath);
  }

  unlockDeskZone(workspacePath: string, deskId: DeskId): SharedContextSnapshot {
    const dir = this.ensureInitialized(workspacePath);
    const current = this.readSnapshot(workspacePath);
    const nextLockedZones: Record<DeskId, string[]> = {
      'agy-lead': [...current.lockedZones['agy-lead']],
      'codex-logic': [...current.lockedZones['codex-logic']],
      'codex-qa': [...current.lockedZones['codex-qa']],
    };
    nextLockedZones[deskId] = [];

    const nextState: PersistedContextState = {
      lockedZones: nextLockedZones,
      recentHandoffs: [...current.recentHandoffs],
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(path.join(dir, 'context-state.json'), JSON.stringify(nextState, null, 2), 'utf8');
    return this.readSnapshot(workspacePath);
  }

  buildCompactContextCapsule(
    workspacePath: string,
    targetDeskId: DeskId,
    maxChars = 4800,
  ): string {
    const snap = this.readSnapshot(workspacePath);
    const otherLocks: string[] = [];
    for (const deskId of ['agy-lead', 'codex-logic', 'codex-qa'] as const) {
      if (deskId === targetDeskId) {
        continue;
      }
      const paths = snap.lockedZones[deskId];
      if (paths.length > 0) {
        otherLocks.push(`- ${deskId} OWNS (DO NOT EDIT): ${paths.join(', ')}`);
      }
    }

    const recentNotes = snap.recentHandoffs
      .slice(0, 3)
      .map(
        (h) =>
          `- [${h.fromDeskId}] ${h.summary}${h.touchedFiles.length ? ` (files: ${h.touchedFiles.join(', ')})` : ''}`,
      )
      .join('\n');

    const sections = [
      `[SHARED PROJECT MAP]\n${snap.projectMap.slice(0, 1600)}`,
      `[ACTIVE CONTRACTS & DECISIONS]\n${snap.activeContracts.slice(0, 1600)}`,
      recentNotes ? `[RECENT TEAM HANDOFFS]\n${recentNotes}` : '',
      otherLocks.length > 0
        ? `[LOCKED FILE ZONES — DO NOT MODIFY]\n${otherLocks.join('\n')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    return sections.length <= maxChars ? sections : `${sections.slice(0, maxChars)}\n...`;
  }

  checkZoneViolation(
    workspacePath: string,
    actingDeskId: DeskId,
    touchedFilePath: string,
  ): DeskId | null {
    const snap = this.readSnapshot(workspacePath);
    const normalizedTouched = normalizeRelPath(touchedFilePath, workspacePath);
    if (!normalizedTouched) {
      return null;
    }

    for (const ownerDesk of ['agy-lead', 'codex-logic', 'codex-qa'] as const) {
      if (ownerDesk === actingDeskId) {
        continue;
      }
      for (const lockPattern of snap.lockedZones[ownerDesk]) {
        const normLock = normalizeRelPath(lockPattern, workspacePath);
        if (!normLock) {
          continue;
        }
        if (
          normalizedTouched === normLock ||
          normalizedTouched.startsWith(`${normLock}/`)
        ) {
          return ownerDesk;
        }
      }
    }
    return null;
  }

  savePastedImages(
    workspacePath: string,
    taskId: string,
    attachments: readonly PastedImageAttachment[] | undefined,
  ): string[] {
    if (!attachments || attachments.length === 0) {
      return [];
    }
    const attachDir = path.join(workspacePath, '.agent-studio', 'attachments');
    fs.mkdirSync(attachDir, { recursive: true });
    ensureGitExclude(workspacePath);

    const savedPaths: string[] = [];
    for (let i = 0; i < Math.min(attachments.length, 4); i += 1) {
      const item = attachments[i];
      if (!item) {
        continue;
      }
      const match = /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/.exec(item.dataUrl);
      if (!match?.[1] || !match[2]) {
        continue;
      }
      const ext = match[1] === 'jpeg' ? 'jpg' : match[1].replace(/[^a-z0-9]/gi, '') || 'png';
      const filePath = path.join(attachDir, `${taskId.slice(0, 8)}-${i + 1}.${ext}`);
      fs.writeFileSync(filePath, Buffer.from(match[2], 'base64'));
      savedPaths.push(filePath);
    }
    return savedPaths;
  }
}
