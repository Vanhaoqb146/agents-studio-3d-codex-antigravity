import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type {
  AntigravityQuotaSummary,
  CodexQuotaSummary,
  QuotaUsageSnapshot,
  UsageBucket,
  UsageGroup,
} from '@agent-studio/shared';
import { discoverAgyBinary } from '../config.ts';

const execFileAsync = promisify(execFile);
const TAIL_BYTES = 196 * 1024;

interface RawAgyUsageBucket {
  id?: string;
  name?: string;
  description?: string;
  window?: string;
  remaining_fraction?: number;
  reset_time?: string;
}

interface RawAgyUsageGroup {
  name?: string;
  description?: string;
  buckets?: RawAgyUsageBucket[];
}

interface RawAgyUsagePayload {
  status?: string;
  response?: string;
  command?: {
    name?: string;
    data?: {
      description?: string;
      groups?: RawAgyUsageGroup[];
    };
  };
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round(value)));
}

function normalizeWindow(raw?: string): UsageBucket['window'] {
  const lower = (raw ?? '').toLowerCase();
  if (lower.includes('5h') || lower.includes('five')) {
    return '5h';
  }
  if (lower.includes('week') || lower.includes('7d')) {
    return 'weekly';
  }
  if (lower.includes('credit')) {
    return 'credits';
  }
  return 'other';
}

export function parseAgyUsageJson(stdout: string): AntigravityQuotaSummary {
  try {
    const parsed = JSON.parse(stdout) as RawAgyUsagePayload;
    const data = parsed.command?.data;
    const rawGroups = Array.isArray(data?.groups) ? data.groups : [];
    const groups: UsageGroup[] = rawGroups
      .filter((g) => Boolean(g?.name))
      .map((g) => ({
        name: g.name!.trim(),
        description: g.description?.trim(),
        buckets: (g.buckets ?? []).map((b, idx) => {
          const remaining = clampPercent((Number(b.remaining_fraction) || 0) * 100);
          return {
            id: b.id?.trim() || `${g.name}-${idx}`,
            label: b.name?.trim() || 'Quota Remaining',
            window: normalizeWindow(b.window ?? b.id ?? b.name),
            remainingPercent: remaining,
            usedPercent: 100 - remaining,
            resetAt: b.reset_time?.trim() || null,
            description: b.description?.trim(),
          };
        }),
      }));

    const planSummary =
      groups.length === 0
        ? (parsed.response?.trim() || data?.description?.trim() || null)
        : (data?.description?.trim() || null);

    return {
      available: groups.length > 0 || Boolean(planSummary),
      planSummary,
      groups,
    };
  } catch (err) {
    return {
      available: false,
      planSummary: null,
      groups: [],
      error: err instanceof Error ? err.message : 'Không đọc được JSON từ agy usage',
    };
  }
}

export async function readAntigravityQuotaUsage(
  timeoutMs = 10_000,
): Promise<AntigravityQuotaSummary> {
  const agyBin = discoverAgyBinary();
  if (!agyBin) {
    return {
      available: false,
      planSummary: null,
      groups: [],
      error: 'Chưa cài đặt agy CLI',
    };
  }
  try {
    const { stdout } = await execFileAsync(agyBin, ['usage', '--json'], {
      encoding: 'utf8',
      timeout: timeoutMs,
      windowsHide: true,
    });
    return parseAgyUsageJson(stdout);
  } catch (err) {
    return {
      available: false,
      planSummary: null,
      groups: [],
      error: err instanceof Error ? err.message : 'Không thể truy vấn agy usage',
    };
  }
}

function collectNewestJsonlFiles(dir: string, limit = 10): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  const files: Array<{ path: string; mtimeMs: number }> = [];
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (entry.isFile() && entry.name.endsWith('.jsonl')) {
        try {
          const stat = fs.statSync(fullPath);
          if (stat.size > 0) {
            files.push({ path: fullPath, mtimeMs: stat.mtimeMs });
          }
        } catch {
          // Ignore disappeared file
        }
      }
    }
  }
  return files
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, limit)
    .map((f) => f.path);
}

function readTailUtf8(filePath: string, maxBytes = TAIL_BYTES): string {
  const stat = fs.statSync(filePath);
  const start = Math.max(0, stat.size - maxBytes);
  const length = stat.size - start;
  if (length <= 0) {
    return '';
  }
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(length);
    fs.readSync(fd, buf, 0, length, start);
    const text = buf.toString('utf8');
    return start > 0 ? text.slice(text.indexOf('\n') + 1) : text;
  } finally {
    fs.closeSync(fd);
  }
}

interface RawCodexTokenCountPayload {
  type?: string;
  info?: {
    last_token_usage?: { total_tokens?: number };
    total_token_usage?: { total_tokens?: number };
    model_context_window?: number;
  };
  rate_limits?: {
    limit_id?: string | null;
    plan_type?: string | null;
    primary?: { used_percent?: number; window_minutes?: number; resets_at?: number } | null;
    secondary?: { used_percent?: number; window_minutes?: number; resets_at?: number } | null;
  };
}

function toIsoReset(unixSeconds?: number | null): string | null {
  if (!unixSeconds || !Number.isFinite(unixSeconds) || unixSeconds <= 0) {
    return null;
  }
  return new Date(unixSeconds * 1000).toISOString();
}

export function readCodexQuotaFromSessions(codexHomeDir?: string): CodexQuotaSummary {
  const sessionsRoot = path.join(codexHomeDir ?? path.join(os.homedir(), '.codex'), 'sessions');
  const recentFiles = collectNewestJsonlFiles(sessionsRoot, 10);
  if (recentFiles.length === 0) {
    return {
      available: false,
      planType: null,
      primaryRemainingPercent: null,
      primaryWindowMinutes: null,
      primaryResetAt: null,
      secondaryRemainingPercent: null,
      secondaryWindowMinutes: null,
      secondaryResetAt: null,
      lastContextUsedTokens: null,
      contextWindowTokens: null,
      lastSampledAt: null,
      sourceSessionId: null,
      staleAfterReset: false,
    };
  }

  for (const filePath of recentFiles) {
    let lines: string[];
    try {
      lines = readTailUtf8(filePath).split(/\r?\n/);
    } catch {
      continue;
    }

    for (let idx = lines.length - 1; idx >= 0; idx -= 1) {
      const line = lines[idx]?.trim();
      if (!line || !line.includes('"token_count"')) {
        continue;
      }
      try {
        const parsed = JSON.parse(line) as {
          timestamp?: string;
          type?: string;
          payload?: RawCodexTokenCountPayload;
        };
        if (parsed.type !== 'event_msg' || parsed.payload?.type !== 'token_count') {
          continue;
        }
        const limits = parsed.payload.rate_limits;
        if (!limits || (!limits.primary && !limits.secondary)) {
          continue;
        }
        const primaryResetSec = limits.primary?.resets_at ?? null;
        const secondaryResetSec = limits.secondary?.resets_at ?? null;
        const staleAfterReset = Boolean(primaryResetSec && primaryResetSec * 1000 < Date.now());
        const fileName = path.basename(filePath, '.jsonl');
        const uuidMatch = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(
          fileName,
        );

        return {
          available: true,
          planType: limits.plan_type ?? null,
          primaryRemainingPercent:
            limits.primary?.used_percent !== undefined
              ? clampPercent(100 - Number(limits.primary.used_percent))
              : null,
          primaryWindowMinutes: limits.primary?.window_minutes ?? null,
          primaryResetAt: toIsoReset(primaryResetSec),
          secondaryRemainingPercent:
            limits.secondary?.used_percent !== undefined
              ? clampPercent(100 - Number(limits.secondary.used_percent))
              : null,
          secondaryWindowMinutes: limits.secondary?.window_minutes ?? null,
          secondaryResetAt: toIsoReset(secondaryResetSec),
          lastContextUsedTokens: parsed.payload.info?.last_token_usage?.total_tokens ?? null,
          contextWindowTokens: parsed.payload.info?.model_context_window ?? null,
          lastSampledAt: parsed.timestamp ?? null,
          sourceSessionId: uuidMatch?.[1] ?? fileName,
          staleAfterReset,
        };
      } catch {
        // Ignore truncated first line or invalid line
      }
    }
  }

  return {
    available: false,
    planType: null,
    primaryRemainingPercent: null,
    primaryWindowMinutes: null,
    primaryResetAt: null,
    secondaryRemainingPercent: null,
    secondaryWindowMinutes: null,
    secondaryResetAt: null,
    lastContextUsedTokens: null,
    contextWindowTokens: null,
    lastSampledAt: null,
    sourceSessionId: null,
    staleAfterReset: false,
  };
}

export function createInitialQuotaUsageSnapshot(codexHomeDir?: string): QuotaUsageSnapshot {
  return {
    checkedAt: new Date().toISOString(),
    antigravity: {
      available: false,
      planSummary: null,
      groups: [],
    },
    codex: readCodexQuotaFromSessions(codexHomeDir),
  };
}

export async function readFullQuotaUsageSnapshot(options?: {
  skipLiveAgyProbe?: boolean;
  codexHomeDir?: string;
}): Promise<QuotaUsageSnapshot> {
  const antigravity = options?.skipLiveAgyProbe
    ? { available: false, planSummary: null, groups: [] }
    : await readAntigravityQuotaUsage();
  const codex = readCodexQuotaFromSessions(options?.codexHomeDir);
  return {
    checkedAt: new Date().toISOString(),
    antigravity,
    codex,
  };
}
