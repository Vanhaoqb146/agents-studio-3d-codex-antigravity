import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { NativeCodexSessionItem, TaskEventRecord } from '@agent-studio/shared';

interface SessionIndexLine {
  id?: string;
  thread_name?: string;
  updated_at?: string;
}

interface SessionHeaderMeta {
  id: string;
  cwd: string | null;
}

function normalizeForMatch(p: string): string {
  const resolved = path.resolve(p).replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function readFirstLineHeader(filePath: string): SessionHeaderMeta | null {
  try {
    const fd = fs.openSync(filePath, 'r');
    try {
      const buf = Buffer.alloc(4096);
      const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
      const firstLine = buf.subarray(0, bytesRead).toString('utf8').split(/\r?\n/)[0]?.trim();
      if (!firstLine || !firstLine.startsWith('{')) {
        return null;
      }
      const parsed = JSON.parse(firstLine) as {
        payload?: { id?: string; session_id?: string; cwd?: string };
      };
      const id = parsed.payload?.id ?? parsed.payload?.session_id;
      if (!id) {
        return null;
      }
      return {
        id,
        cwd: typeof parsed.payload?.cwd === 'string' ? parsed.payload.cwd : null,
      };
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
}

function collectRecentSessionFiles(sessionsRoot: string, maxFiles = 120): string[] {
  if (!fs.existsSync(sessionsRoot)) {
    return [];
  }
  const found: Array<{ filePath: string; mtimeMs: number }> = [];

  const walk = (dir: string, depth: number): void => {
    if (depth > 4) {
      return;
    }
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath, depth + 1);
      } else if (entry.isFile() && entry.name.endsWith('.jsonl')) {
        try {
          found.push({ filePath: fullPath, mtimeMs: fs.statSync(fullPath).mtimeMs });
        } catch {
          // Skip inaccessible file
        }
      }
    }
  };

  walk(sessionsRoot, 0);
  return found
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, maxFiles)
    .map((item) => item.filePath);
}

export function listNativeCodexSessions(
  workspacePath?: string,
  limit = 35,
  codexHomeDir?: string,
): NativeCodexSessionItem[] {
  const codexDir = codexHomeDir ?? path.join(os.homedir(), '.codex');
  const indexPath = path.join(codexDir, 'session_index.jsonl');
  const sessionsDir = path.join(codexDir, 'sessions');

  const indexed = new Map<string, { title: string; updatedAt: string }>();
  if (fs.existsSync(indexPath)) {
    try {
      const lines = fs
        .readFileSync(indexPath, 'utf8')
        .split(/\r?\n/)
        .filter((l) => l.trim().startsWith('{'))
        .slice(-250);
      for (const line of lines) {
        try {
          const obj = JSON.parse(line) as SessionIndexLine;
          if (obj.id) {
            indexed.set(obj.id, {
              title: obj.thread_name?.trim() || `Phiên ${obj.id.slice(0, 8)}`,
              updatedAt: obj.updated_at ?? new Date().toISOString(),
            });
          }
        } catch {
          // Ignore malformed line
        }
      }
    } catch {
      // Ignore read errors
    }
  }

  const cwdByThreadId = new Map<string, string | null>();
  for (const filePath of collectRecentSessionFiles(sessionsDir, 120)) {
    const header = readFirstLineHeader(filePath);
    if (header) {
      cwdByThreadId.set(header.id, header.cwd);
      if (!indexed.has(header.id)) {
        const mtime = fs.statSync(filePath).mtime.toISOString();
        indexed.set(header.id, {
          title: `Phiên Codex (${header.id.slice(0, 8)})`,
          updatedAt: mtime,
        });
      }
    }
  }

  const targetNorm =
    workspacePath && workspacePath.trim().length > 0
      ? normalizeForMatch(workspacePath)
      : null;

  const isMatch = (cwd: string | null): boolean => {
    if (!targetNorm) {
      return true;
    }
    if (!cwd) {
      return false;
    }
    const itemNorm = normalizeForMatch(cwd);
    return itemNorm === targetNorm || itemNorm.startsWith(`${targetNorm}${path.sep}`);
  };

  const allItems: NativeCodexSessionItem[] = Array.from(indexed.entries())
    .map(([threadId, info]) => {
      const cwd = cwdByThreadId.get(threadId) ?? null;
      return {
        threadId,
        title: info.title,
        cwd,
        updatedAt: info.updatedAt,
        sourceBadge: 'Codex CLI',
        matchesActiveWorkspace: isMatch(cwd),
      };
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  if (!targetNorm) {
    return allItems.slice(0, limit);
  }

  const matching = allItems
    .filter((item) => item.matchesActiveWorkspace)
    .slice(0, Math.min(limit, 25));
  const matchingIds = new Set(matching.map((m) => m.threadId));
  const others = allItems
    .filter((item) => !matchingIds.has(item.threadId))
    .slice(0, Math.max(0, limit - matching.length));

  return [...matching, ...others].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function unwrapCodexUserText(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const ignoredPrefixes = [
    '# AGENTS.md instructions',
    '<INSTRUCTIONS>',
    '<environment_context>',
    '<permissions instructions>',
    '<turn_aborted>',
    '<app-context>',
    '<multi_agent_role>',
    '<multi_agent_mode>',
  ];
  if (ignoredPrefixes.some((p) => trimmed.startsWith(p))) {
    return null;
  }
  for (const marker of ['[FOLLOW-UP / STEER INSTRUCTION]', '[COMMANDER TASK]']) {
    const idx = trimmed.lastIndexOf(marker);
    if (idx >= 0) {
      const after = trimmed.slice(idx + marker.length).trim();
      return after || null;
    }
  }
  return trimmed;
}

function extractCodexMessageText(content: unknown): string {
  if (!Array.isArray(content)) {
    return typeof content === 'string' ? content : '';
  }
  return content
    .map((part) => {
      if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
        return (part as { text: string }).text;
      }
      return '';
    })
    .filter(Boolean)
    .join('\n');
}

function findCodexSessionFile(threadId: string, sessionsDir: string): string | null {
  const cleanId = threadId.trim();
  if (!cleanId || !/^[a-zA-Z0-9._-]+$/.test(cleanId) || !fs.existsSync(sessionsDir)) {
    return null;
  }
  const files = collectRecentSessionFiles(sessionsDir, 200);
  const byName = files.find((f) => path.basename(f).includes(cleanId));
  if (byName) {
    return byName;
  }
  for (const filePath of files) {
    const meta = readFirstLineHeader(filePath);
    if (meta?.id === cleanId) {
      return filePath;
    }
  }
  return null;
}

export function readNativeCodexEvents(
  threadId: string,
  codexHomeDir?: string,
): TaskEventRecord[] {
  const codexDir = codexHomeDir ?? path.join(os.homedir(), '.codex');
  const sessionFile = findCodexSessionFile(threadId, path.join(codexDir, 'sessions'));
  if (!sessionFile) {
    return [];
  }

  let rawText = '';
  try {
    const stat = fs.statSync(sessionFile);
    const maxBytes = 1_572_864;
    const fd = fs.openSync(sessionFile, 'r');
    try {
      const len = Math.min(stat.size, maxBytes);
      const offset = Math.max(0, stat.size - len);
      const buf = Buffer.alloc(len);
      const read = fs.readSync(fd, buf, 0, len, offset);
      rawText = buf.subarray(0, read).toString('utf8');
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return [];
  }

  const events: TaskEventRecord[] = [];
  let nextId = 1;
  const taskId = `native-${threadId}`;

  for (const line of rawText.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{')) {
      continue;
    }
    let parsed: {
      timestamp?: string;
      type?: string;
      payload?: { type?: string; role?: string; content?: unknown };
    };
    try {
      parsed = JSON.parse(trimmed) as typeof parsed;
    } catch {
      continue;
    }

    if (parsed.type !== 'response_item' || parsed.payload?.type !== 'message') {
      continue;
    }
    const createdAt = parsed.timestamp ?? new Date().toISOString();
    const rawMsgText = extractCodexMessageText(parsed.payload.content);

    if (parsed.payload.role === 'user') {
      const cleanUser = unwrapCodexUserText(rawMsgText);
      if (cleanUser) {
        events.push({
          id: nextId++,
          taskId,
          deskId: 'codex-logic',
          kind: 'system',
          visualState: 'done',
          summary: cleanUser.slice(0, 200),
          detail: cleanUser,
          createdAt,
        });
      }
    } else if (parsed.payload.role === 'assistant' && rawMsgText.trim()) {
      const reply = rawMsgText.trim();
      events.push({
        id: nextId++,
        taskId,
        deskId: 'codex-logic',
        kind: 'message',
        visualState: 'done',
        summary: reply.replace(/\s+/g, ' ').slice(0, 200),
        detail: reply,
        createdAt,
      });
    }
  }

  return events.slice(-80);
}
