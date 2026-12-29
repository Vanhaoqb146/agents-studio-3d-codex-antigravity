import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import type { NativeCodexSessionItem } from '@agent-studio/shared';
import { discoverGeminiRootDir } from '../config.ts';

export type AntigravityResumeResolution =
  | { readonly mode: 'fresh' }
  | { readonly mode: 'native-cli'; readonly conversationId: string }
  | {
      readonly mode: 'desktop-bridge';
      readonly sourceConversationId: string;
      readonly handoffTranscript: string;
    }
  | { readonly mode: 'missing-fallback'; readonly missingId: string };

const ROLE_PROMPT_MARKERS = [
  '[CHỈ ĐẠO NỐI TIẾP / NẮN HƯỚNG TỪ ANH]',
  '[NHIỆM VỤ TỪ ANH CHỈ HUY]',
] as const;

function normalizePathForMatch(p: string): string {
  const resolved = path.resolve(p).replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function decodeSingleWorkspaceUri(uri: string): string | null {
  const trimmed = uri.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.toLowerCase().startsWith('file://')) {
    try {
      return fileURLToPath(trimmed);
    } catch {
      try {
        const decoded = decodeURIComponent(trimmed.replace(/^file:\/\/\/?/i, ''));
        return process.platform === 'win32' ? decoded.replace(/\//g, '\\') : `/${decoded}`;
      } catch {
        return null;
      }
    }
  }
  return trimmed;
}

export function decodeWorkspaceUris(rawJson: string | null | undefined): string[] {
  if (!rawJson || !rawJson.trim()) {
    return [];
  }
  try {
    const parsed = JSON.parse(rawJson) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter((item): item is string => typeof item === 'string')
      .map(decodeSingleWorkspaceUri)
      .filter((item): item is string => Boolean(item));
  } catch {
    return [];
  }
}

interface SummaryRowMeta {
  readonly title: string;
  readonly workspacePaths: readonly string[];
  readonly isHidden: boolean;
}

function readConversationSummaryMap(dbPath: string): Map<string, SummaryRowMeta> {
  const map = new Map<string, SummaryRowMeta>();
  if (!fs.existsSync(dbPath)) {
    return map;
  }
  try {
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      const rows = db
        .prepare(
          `SELECT conversation_id, title, workspace_uris, parent_conversation_id, nesting_depth, killed
           FROM conversation_summaries`,
        )
        .all() as Array<{
        conversation_id?: string;
        title?: string;
        workspace_uris?: string;
        parent_conversation_id?: string;
        nesting_depth?: number;
        killed?: number;
      }>;

      for (const row of rows) {
        if (!row.conversation_id) {
          continue;
        }
        const hasParent = Boolean(row.parent_conversation_id && row.parent_conversation_id.trim());
        const isNested = typeof row.nesting_depth === 'number' && row.nesting_depth > 0;
        const isKilled = Boolean(row.killed);
        map.set(row.conversation_id, {
          title: row.title?.trim() ?? '',
          workspacePaths: decodeWorkspaceUris(row.workspace_uris),
          isHidden: hasParent || isNested || isKilled,
        });
      }
    } finally {
      db.close();
    }
  } catch {
    // Gracefully fall back to transcript-only inspection if summary DB is absent
  }
  return map;
}

export function extractCleanUserRequest(rawContent: string): string | null {
  if (!rawContent || !rawContent.trim()) {
    return null;
  }
  if (rawContent.includes('<SYSTEM_MESSAGE>') && !rawContent.includes('<USER_REQUEST>')) {
    return null;
  }

  let body = rawContent;
  const reqMatch = /<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i.exec(rawContent);
  if (reqMatch?.[1]) {
    body = reqMatch[1];
  } else {
    body = body
      .replace(/<ADDITIONAL_METADATA>[\s\S]*$/i, '')
      .replace(/<USER_SETTINGS_CHANGE>[\s\S]*$/i, '');
  }

  for (const marker of ROLE_PROMPT_MARKERS) {
    const idx = body.lastIndexOf(marker);
    if (idx >= 0) {
      body = body.slice(idx + marker.length);
      break;
    }
  }

  const trimmed = body.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readFileSlice(filePath: string, offset: number, length: number): string {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(length);
    const bytesRead = fs.readSync(fd, buf, 0, length, offset);
    return buf.subarray(0, bytesRead).toString('utf8');
  } finally {
    fs.closeSync(fd);
  }
}

function extractSafeTitleFromTranscript(transcriptPath: string, convId: string): string {
  try {
    const text = readFileSlice(transcriptPath, 0, 32_768);
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('{')) {
        continue;
      }
      try {
        const parsed = JSON.parse(trimmed) as Record<string, unknown>;
        let candidate: string | null = null;
        if (parsed['type'] === 'USER_INPUT' && typeof parsed['content'] === 'string') {
          candidate = extractCleanUserRequest(parsed['content']);
        } else if (typeof parsed['user_input'] === 'string') {
          candidate = parsed['user_input'];
        } else if (typeof parsed['text'] === 'string') {
          candidate = parsed['text'];
        } else if (typeof parsed['focus'] === 'string') {
          candidate = parsed['focus'];
        }

        if (candidate && candidate.trim().length > 1) {
          const clean = candidate.replace(/\s+/g, ' ').trim();
          return clean.length <= 84 ? clean : `${clean.slice(0, 83)}…`;
        }
      } catch {
        // Skip partial or malformed JSON line
      }
    }
  } catch {
    // Non-fatal
  }
  return `Phiên Antigravity (${convId.slice(0, 8)})`;
}

function parseDialogueEntriesFromText(
  rawText: string,
): Array<{ role: 'user' | 'assistant'; text: string }> {
  const entries: Array<{ role: 'user' | 'assistant'; text: string }> = [];
  for (const line of rawText.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{')) {
      continue;
    }
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (parsed['type'] === 'USER_INPUT' && typeof parsed['content'] === 'string') {
        const clean = extractCleanUserRequest(parsed['content']);
        if (clean) {
          entries.push({ role: 'user', text: clean.slice(0, 600) });
        }
      } else if (
        parsed['type'] === 'PLANNER_RESPONSE' &&
        typeof parsed['content'] === 'string' &&
        parsed['content'].trim().length > 0
      ) {
        entries.push({ role: 'assistant', text: parsed['content'].trim().slice(0, 900) });
      }
    } catch {
      // Skip truncated first line from tail slice
    }
  }
  return entries;
}

function buildDesktopHandoffTranscript(transcriptPath: string, convId: string): string {
  const header = [
    `[NGỮ CẢNH KẾ THỪA TỪ PHIÊN ANTIGRAVITY DESKTOP APP (${convId})]`,
    `(Ghi chú hệ thống: Phiên ${convId} đang lưu trên Antigravity Desktop App. Dưới đây là lịch sử trao đổi gần nhất của Anh Chỉ Huy trên App để bạn nắm trọn mạch việc và làm tiếp ngay tại Văn Phòng; từ lượt sau trên Văn Phòng sẽ tự động nối tiếp trực tiếp trên phiên CLI mới.)`,
  ].join('\n');

  try {
    const stat = fs.statSync(transcriptPath);
    const headText = readFileSlice(transcriptPath, 0, Math.min(stat.size, 32_768));
    const headEntries = parseDialogueEntriesFromText(headText);
    const openingGoal = headEntries.find((e) => e.role === 'user') ?? null;

    const tailSize = Math.min(stat.size, 524_288);
    const tailOffset = Math.max(0, stat.size - tailSize);
    const tailText = tailOffset === 0 ? headText : readFileSlice(transcriptPath, tailOffset, tailSize);
    const tailEntries = parseDialogueEntriesFromText(tailText);
    const recentEntries = tailEntries.slice(-8);

    const lines: string[] = [header, '---'];
    if (
      openingGoal &&
      !recentEntries.some((e) => e.role === 'user' && e.text === openingGoal.text)
    ) {
      lines.push(`[Mục tiêu mở đầu của Anh Chỉ Huy]: ${openingGoal.text}`);
    }

    for (const entry of recentEntries) {
      const label = entry.role === 'user' ? '[Anh Chỉ Huy]' : '[Antigravity App]';
      lines.push(`${label}: ${entry.text}`);
    }
    lines.push('---');

    const assembled = lines.join('\n');
    return assembled.length <= 6200 ? assembled : `${assembled.slice(0, 6190)}\n---`;
  } catch {
    return header;
  }
}

interface ScannedSession {
  readonly id: string;
  readonly transcriptPath: string;
  readonly mtimeMs: number;
  readonly sourceBadge: string;
  readonly summaryTitle: string;
  readonly workspacePaths: readonly string[];
}

function scanBrainDirectory(params: {
  brainDir: string;
  conversationsDir?: string;
  summaryDbPath: string;
  sourceBadge: string;
}): ScannedSession[] {
  if (!fs.existsSync(params.brainDir)) {
    return [];
  }
  const summaryMap = readConversationSummaryMap(params.summaryDbPath);
  try {
    return fs
      .readdirSync(params.brainDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => {
        const meta = summaryMap.get(entry.name);
        if (meta?.isHidden) {
          return null;
        }
        if (params.conversationsDir) {
          const dbPath = path.join(params.conversationsDir, `${entry.name}.db`);
          if (!fs.existsSync(dbPath)) {
            return null;
          }
        }
        const transcriptPath = path.join(
          params.brainDir,
          entry.name,
          '.system_generated',
          'logs',
          'transcript.jsonl',
        );
        if (!fs.existsSync(transcriptPath)) {
          return null;
        }
        try {
          const stat = fs.statSync(transcriptPath);
          return {
            id: entry.name,
            transcriptPath,
            mtimeMs: stat.mtimeMs,
            sourceBadge: params.sourceBadge,
            summaryTitle: meta?.title ?? '',
            workspacePaths: meta?.workspacePaths ?? [],
          };
        } catch {
          return null;
        }
      })
      .filter((item): item is ScannedSession => Boolean(item));
  } catch {
    return [];
  }
}

function doesSessionMatchWorkspace(
  sessionPaths: readonly string[],
  targetNorm: string | null,
): boolean {
  if (!targetNorm) {
    return true;
  }
  return sessionPaths.some((p) => {
    const norm = normalizePathForMatch(p);
    return norm === targetNorm || norm.startsWith(`${targetNorm}${path.sep}`);
  });
}

export function listNativeAntigravitySessions(
  workspacePath?: string | null,
  limit = 35,
  geminiRootOverride?: string,
): NativeCodexSessionItem[] {
  const geminiRoot = geminiRootOverride ?? discoverGeminiRootDir();
  const targetNorm =
    workspacePath && workspacePath.trim().length > 0
      ? normalizePathForMatch(workspacePath)
      : null;

  const cliSessions = scanBrainDirectory({
    brainDir: path.join(geminiRoot, 'antigravity-cli', 'brain'),
    conversationsDir: path.join(geminiRoot, 'antigravity-cli', 'conversations'),
    summaryDbPath: path.join(geminiRoot, 'antigravity-cli', 'conversation_summaries.db'),
    sourceBadge: 'Văn Phòng / CLI',
  });

  const appSessions = scanBrainDirectory({
    brainDir: path.join(geminiRoot, 'antigravity', 'brain'),
    summaryDbPath: path.join(geminiRoot, 'antigravity', 'conversation_summaries.db'),
    sourceBadge: 'Antigravity App',
  });

  const byId = new Map<string, ScannedSession>();
  for (const item of cliSessions) {
    byId.set(item.id, item);
  }
  for (const item of appSessions) {
    if (!byId.has(item.id)) {
      byId.set(item.id, item);
    }
  }

  const sortedAll = Array.from(byId.values()).sort((a, b) => b.mtimeMs - a.mtimeMs);
  let selected: ScannedSession[];
  if (targetNorm) {
    const matching = sortedAll
      .filter((item) => doesSessionMatchWorkspace(item.workspacePaths, targetNorm))
      .slice(0, Math.min(limit, 25));
    const matchingIds = new Set(matching.map((m) => m.id));
    const others = sortedAll
      .filter((item) => !matchingIds.has(item.id))
      .slice(0, Math.max(0, limit - matching.length));
    selected = [...matching, ...others].sort((a, b) => b.mtimeMs - a.mtimeMs);
  } else {
    selected = sortedAll.slice(0, limit);
  }

  return selected.map((item) => ({
    threadId: item.id,
    title: item.summaryTitle || extractSafeTitleFromTranscript(item.transcriptPath, item.id),
    cwd: item.workspacePaths[0] ?? null,
    updatedAt: new Date(item.mtimeMs).toISOString(),
    sourceBadge: item.sourceBadge,
    matchesActiveWorkspace: doesSessionMatchWorkspace(item.workspacePaths, targetNorm),
  }));
}

export function resolveAntigravitySessionResume(
  sessionId: string | null,
  geminiRootOverride?: string,
): AntigravityResumeResolution {
  const cleanId = sessionId?.trim() ?? '';
  if (!cleanId) {
    return { mode: 'fresh' };
  }

  const geminiRoot = geminiRootOverride ?? discoverGeminiRootDir();
  const cliDbPath = path.join(geminiRoot, 'antigravity-cli', 'conversations', `${cleanId}.db`);
  if (fs.existsSync(cliDbPath)) {
    return { mode: 'native-cli', conversationId: cleanId };
  }

  const appTranscriptPath = path.join(
    geminiRoot,
    'antigravity',
    'brain',
    cleanId,
    '.system_generated',
    'logs',
    'transcript.jsonl',
  );
  if (fs.existsSync(appTranscriptPath)) {
    return {
      mode: 'desktop-bridge',
      sourceConversationId: cleanId,
      handoffTranscript: buildDesktopHandoffTranscript(appTranscriptPath, cleanId),
    };
  }

  return { mode: 'missing-fallback', missingId: cleanId };
}
