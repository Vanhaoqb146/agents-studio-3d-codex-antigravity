import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  DeskId,
  HandoffEntry,
  PastedImageAttachment,
  PublishContextPayload,
  SharedContextSnapshot,
  SharedContextStats,
} from '@agent-studio/shared';
import {
  generateAutoProjectMap,
  isProjectMapEmptyOrStale,
} from './projectMapGenerator.ts';

export const DEFAULT_CAPSULE_BUDGET = 6000;
export const CONTRACTS_CHAR_BUDGET = 3200;
export const HANDOFFS_CHAR_BUDGET = 1000;
export const MAP_CHAR_BUDGET = 1500;

const DESK_IDS: readonly DeskId[] = ['agy-lead', 'codex-logic', 'codex-qa'];
const DEDUPE_WINDOW_MS = 30_000;
const MAX_HANDOFF_FILES = 8;

interface PersistedContextState {
  lockedZones: Record<DeskId, string[]>;
  recentHandoffs: HandoffEntry[];
  projectMapManual?: boolean;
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

function hashContent(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function sanitizeSummary(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

function selectBalancedHandoffs(handoffs: readonly HandoffEntry[], maxCount = 4): HandoffEntry[] {
  const pickedIds = new Set<string>();
  const picked: HandoffEntry[] = [];

  for (const deskId of ['codex-logic', 'agy-lead', 'codex-qa'] as const) {
    const latestForDesk = handoffs.find((h) => h.fromDeskId === deskId);
    if (latestForDesk && !pickedIds.has(latestForDesk.id)) {
      pickedIds.add(latestForDesk.id);
      picked.push(latestForDesk);
    }
  }

  for (const entry of handoffs) {
    if (picked.length >= maxCount) {
      break;
    }
    if (!pickedIds.has(entry.id)) {
      pickedIds.add(entry.id);
      picked.push(entry);
    }
  }

  return picked
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, maxCount);
}

function formatHandoffLine(entry: HandoffEntry): string {
  let filesSuffix = '';
  if (entry.touchedFiles.length > 0) {
    const shown = entry.touchedFiles.slice(0, MAX_HANDOFF_FILES);
    const extra = entry.touchedFiles.length - shown.length;
    filesSuffix = ` (files: ${shown.join(', ')}${extra > 0 ? `, +${extra} more` : ''})`;
  }
  return `- [${entry.fromDeskId}] ${entry.summary}${filesSuffix}`;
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
  private readonly lastInjectedHashByThread = new Map<string, string>();

  private getContextDir(workspacePath: string): string {
    return path.join(workspacePath, '.agent-studio', 'context');
  }

  private getThreadHashKey(workspacePath: string, deskId: DeskId, threadId: string): string {
    return `${workspacePath}::${deskId}::${threadId}`;
  }

  private readPersistedState(stateFile: string): PersistedContextState {
    try {
      const parsed = JSON.parse(fs.readFileSync(stateFile, 'utf8')) as Partial<PersistedContextState>;
      return {
        lockedZones: {
          'agy-lead': parsed.lockedZones?.['agy-lead'] ?? [],
          'codex-logic': parsed.lockedZones?.['codex-logic'] ?? [],
          'codex-qa': parsed.lockedZones?.['codex-qa'] ?? [],
        },
        recentHandoffs: Array.isArray(parsed.recentHandoffs) ? parsed.recentHandoffs : [],
        projectMapManual: Boolean(parsed.projectMapManual),
        updatedAt: parsed.updatedAt ?? new Date().toISOString(),
      };
    } catch {
      return {
        lockedZones: {
          'agy-lead': [],
          'codex-logic': [],
          'codex-qa': [],
        },
        recentHandoffs: [],
        projectMapManual: false,
        updatedAt: new Date().toISOString(),
      };
    }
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
        projectMapManual: false,
        updatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(stateFile, JSON.stringify(initial, null, 2), 'utf8');
    }
    return dir;
  }

  private buildCapsuleFromParts(
    projectMap: string,
    activeContracts: string,
    lockedZones: Readonly<Record<DeskId, readonly string[]>>,
    recentHandoffs: readonly HandoffEntry[],
    targetDeskId: DeskId,
    maxChars: number,
  ): string {
    const otherLocks: string[] = [];
    for (const deskId of DESK_IDS) {
      if (deskId === targetDeskId) {
        continue;
      }
      const paths = lockedZones[deskId];
      if (paths.length > 0) {
        otherLocks.push(`- ${deskId} OWNS (DO NOT EDIT): ${paths.join(', ')}`);
      }
    }

    // Priority 1: Locked File Zones (never truncated)
    const locksSection =
      otherLocks.length > 0
        ? `[LOCKED FILE ZONES — DO NOT MODIFY]\n${otherLocks.join('\n')}`
        : '';

    // Priority 2: Active Contracts (up to CONTRACTS_CHAR_BUDGET)
    const contractsTrimmed = activeContracts.trim();
    const contractsBody =
      contractsTrimmed.length > CONTRACTS_CHAR_BUDGET
        ? `${contractsTrimmed.slice(0, CONTRACTS_CHAR_BUDGET)}\n... (đã rút gọn — đọc đầy đủ tại .agent-studio/context/active-contracts.md)`
        : contractsTrimmed;
    const contractsSection = contractsBody ? `[ACTIVE CONTRACTS & DECISIONS]\n${contractsBody}` : '';

    // Priority 3: Balanced Recent Handoffs (up to HANDOFFS_CHAR_BUDGET)
    const balanced = selectBalancedHandoffs(recentHandoffs, 4);
    const handoffLines: string[] = [];
    let handoffUsed = 0;
    for (const entry of balanced) {
      const line = formatHandoffLine(entry);
      const nextSize = handoffUsed + (handoffLines.length > 0 ? 1 : 0) + line.length;
      if (handoffLines.length > 0 && nextSize > HANDOFFS_CHAR_BUDGET) {
        break;
      }
      handoffLines.push(line.slice(0, HANDOFFS_CHAR_BUDGET));
      handoffUsed = nextSize;
    }
    const handoffsSection =
      handoffLines.length > 0 ? `[RECENT TEAM HANDOFFS]\n${handoffLines.join('\n')}` : '';

    // Priority 4: Project Map (uses remaining budget, clamped between 800 and MAP_CHAR_BUDGET)
    const nonMapText = [contractsSection, handoffsSection, locksSection]
      .filter(Boolean)
      .join('\n\n');
    const separatorReserve = nonMapText ? 2 : 0;
    const headerReserve = '[SHARED PROJECT MAP]\n'.length;
    const rawRemaining = maxChars - nonMapText.length - separatorReserve - headerReserve;
    let mapSection = '';
    if (rawRemaining > 0) {
      const mapLimit = Math.min(MAP_CHAR_BUDGET, Math.max(800, rawRemaining));
      const trimmedMap = projectMap.trim();
      if (trimmedMap) {
        mapSection = `[SHARED PROJECT MAP]\n${trimmedMap.slice(0, Math.min(mapLimit, rawRemaining))}`;
      }
    }

    const sections = [mapSection, contractsSection, handoffsSection, locksSection]
      .filter(Boolean)
      .join('\n\n');

    return sections.length <= maxChars ? sections : `${sections.slice(0, maxChars)}\n...`;
  }

  private computeStats(
    projectMap: string,
    activeContracts: string,
    lockedZones: Readonly<Record<DeskId, readonly string[]>>,
    recentHandoffs: readonly HandoffEntry[],
    mapAutoManaged: boolean,
  ): SharedContextStats {
    const capsule = this.buildCapsuleFromParts(
      projectMap,
      activeContracts,
      lockedZones,
      recentHandoffs,
      'codex-logic',
      DEFAULT_CAPSULE_BUDGET,
    );
    const contractsChars = activeContracts.trim().length;
    return {
      capsuleChars: capsule.length,
      capsuleBudget: DEFAULT_CAPSULE_BUDGET,
      estimatedTokens: Math.ceil(capsule.length / 4),
      contractsChars,
      contractsBudget: CONTRACTS_CHAR_BUDGET,
      contractsTruncated: contractsChars > CONTRACTS_CHAR_BUDGET,
      mapAutoManaged,
    };
  }

  readSnapshot(workspacePath: string): SharedContextSnapshot {
    const dir = this.ensureInitialized(workspacePath);
    const mapFile = path.join(dir, 'project-map.md');
    const contractsFile = path.join(dir, 'active-contracts.md');
    const stateFile = path.join(dir, 'context-state.json');

    const state = this.readPersistedState(stateFile);
    let projectMap = fs.readFileSync(mapFile, 'utf8');
    if (!state.projectMapManual && isProjectMapEmptyOrStale(workspacePath, mapFile, projectMap)) {
      projectMap = generateAutoProjectMap(workspacePath);
      try {
        fs.writeFileSync(mapFile, projectMap, 'utf8');
      } catch {
        // Non-fatal if read-only
      }
    }

    const activeContracts = fs.readFileSync(contractsFile, 'utf8');
    const mapAutoManaged = !state.projectMapManual;
    const stats = this.computeStats(
      projectMap,
      activeContracts,
      state.lockedZones,
      state.recentHandoffs,
      mapAutoManaged,
    );

    return {
      workspacePath,
      projectMap,
      activeContracts,
      lockedZones: state.lockedZones,
      recentHandoffs: state.recentHandoffs,
      updatedAt: state.updatedAt,
      stats,
    };
  }

  refreshProjectMap(workspacePath: string): SharedContextSnapshot {
    const dir = this.ensureInitialized(workspacePath);
    const mapFile = path.join(dir, 'project-map.md');
    const stateFile = path.join(dir, 'context-state.json');

    const freshMap = generateAutoProjectMap(workspacePath);
    fs.writeFileSync(mapFile, freshMap, 'utf8');

    const state = this.readPersistedState(stateFile);
    const nextState: PersistedContextState = {
      ...state,
      projectMapManual: false,
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(stateFile, JSON.stringify(nextState, null, 2), 'utf8');

    return this.readSnapshot(workspacePath);
  }

  publishUpdate(
    workspacePath: string,
    fromDeskId: DeskId,
    payload: PublishContextPayload,
  ): SharedContextSnapshot {
    const dir = this.ensureInitialized(workspacePath);
    const stateFile = path.join(dir, 'context-state.json');
    const currentState = this.readPersistedState(stateFile);

    let projectMapManual = Boolean(currentState.projectMapManual);
    if (typeof payload.projectMap === 'string' && payload.projectMap.trim().length > 0) {
      fs.writeFileSync(path.join(dir, 'project-map.md'), payload.projectMap.trim() + '\n', 'utf8');
      projectMapManual = true;
    }
    if (typeof payload.apiContracts === 'string' && payload.apiContracts.trim().length > 0) {
      fs.writeFileSync(
        path.join(dir, 'active-contracts.md'),
        payload.apiContracts.trim() + '\n',
        'utf8',
      );
    }

    const now = new Date().toISOString();
    const nowMs = Date.parse(now);
    const nextLockedZones: Record<DeskId, string[]> = {
      'agy-lead': [...currentState.lockedZones['agy-lead']],
      'codex-logic': [...currentState.lockedZones['codex-logic']],
      'codex-qa': [...currentState.lockedZones['codex-qa']],
    };
    if (payload.lockedPaths !== undefined) {
      nextLockedZones[fromDeskId] = payload.lockedPaths
        .map((p) => p.trim())
        .filter((p) => p.length > 0);
    }

    const cleanedSummary = sanitizeSummary(payload.summary);
    const prevTop = currentState.recentHandoffs[0];
    const isDuplicate =
      Boolean(prevTop) &&
      prevTop!.fromDeskId === fromDeskId &&
      prevTop!.summary === cleanedSummary &&
      nowMs - Date.parse(prevTop!.createdAt) <= DEDUPE_WINDOW_MS;

    const nextHandoffs = isDuplicate
      ? [...currentState.recentHandoffs]
      : [
          {
            id: crypto.randomUUID(),
            fromDeskId,
            summary: cleanedSummary,
            apiContracts: payload.apiContracts?.trim() ?? '',
            touchedFiles: [...(payload.touchedFiles ?? [])],
            lockedPaths: [...nextLockedZones[fromDeskId]],
            createdAt: now,
          },
          ...currentState.recentHandoffs,
        ].slice(0, 12);

    const nextState: PersistedContextState = {
      lockedZones: nextLockedZones,
      recentHandoffs: nextHandoffs,
      projectMapManual,
      updatedAt: now,
    };
    fs.writeFileSync(stateFile, JSON.stringify(nextState, null, 2), 'utf8');

    return this.readSnapshot(workspacePath);
  }

  unlockDeskZone(workspacePath: string, deskId: DeskId): SharedContextSnapshot {
    const dir = this.ensureInitialized(workspacePath);
    const stateFile = path.join(dir, 'context-state.json');
    const currentState = this.readPersistedState(stateFile);
    const nextLockedZones: Record<DeskId, string[]> = {
      'agy-lead': [...currentState.lockedZones['agy-lead']],
      'codex-logic': [...currentState.lockedZones['codex-logic']],
      'codex-qa': [...currentState.lockedZones['codex-qa']],
    };
    nextLockedZones[deskId] = [];

    const nextState: PersistedContextState = {
      lockedZones: nextLockedZones,
      recentHandoffs: [...currentState.recentHandoffs],
      projectMapManual: Boolean(currentState.projectMapManual),
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(stateFile, JSON.stringify(nextState, null, 2), 'utf8');
    return this.readSnapshot(workspacePath);
  }

  buildCompactContextCapsule(
    workspacePath: string,
    targetDeskId: DeskId,
    maxChars = DEFAULT_CAPSULE_BUDGET,
  ): string {
    const snap = this.readSnapshot(workspacePath);
    return this.buildCapsuleFromParts(
      snap.projectMap,
      snap.activeContracts,
      snap.lockedZones,
      snap.recentHandoffs,
      targetDeskId,
      maxChars,
    );
  }

  buildCapsuleForTurn(
    workspacePath: string,
    deskId: DeskId,
    threadId: string | null,
    opts?: { isSteer?: boolean },
  ): string | null {
    const capsule = this.buildCompactContextCapsule(workspacePath, deskId);
    const hash = hashContent(capsule);
    if (threadId) {
      const key = this.getThreadHashKey(workspacePath, deskId, threadId);
      if (this.lastInjectedHashByThread.get(key) === hash) {
        return null;
      }
      this.lastInjectedHashByThread.set(key, hash);
      return opts?.isSteer
        ? `[SHARED CONTEXT UPDATED — VUI LÒNG CẬP NHẬT]\n${capsule}`
        : capsule;
    }
    return capsule;
  }

  rememberThreadCapsule(
    workspacePath: string,
    deskId: DeskId,
    threadId: string,
    capsule: string | null,
  ): void {
    if (!capsule) {
      return;
    }
    const stripped = capsule.replace(/^\[SHARED CONTEXT UPDATED — VUI LÒNG CẬP NHẬT\]\n/, '');
    const key = this.getThreadHashKey(workspacePath, deskId, threadId);
    this.lastInjectedHashByThread.set(key, hashContent(stripped));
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

    for (const ownerDesk of DESK_IDS) {
      if (ownerDesk === actingDeskId) {
        continue;
      }
      for (const lockPattern of snap.lockedZones[ownerDesk]) {
        const normLock = normalizeRelPath(lockPattern, workspacePath);
        if (!normLock) {
          continue;
        }
        if (normalizedTouched === normLock || normalizedTouched.startsWith(`${normLock}/`)) {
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
