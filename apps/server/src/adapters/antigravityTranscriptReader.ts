import fs from 'node:fs';
import path from 'node:path';
import type { TaskEventRecord } from '@agent-studio/shared';
import { discoverGeminiRootDir } from '../config.ts';
import { extractCleanUserRequest } from './antigravityNativeHistory.ts';

function readTranscriptWindow(filePath: string, maxTailBytes = 1_572_864): string {
  const stat = fs.statSync(filePath);
  const fd = fs.openSync(filePath, 'r');
  try {
    if (stat.size <= maxTailBytes) {
      const buf = Buffer.alloc(stat.size);
      const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
      return buf.subarray(0, bytesRead).toString('utf8');
    }

    const headLen = 65_536;
    const headBuf = Buffer.alloc(headLen);
    const headRead = fs.readSync(fd, headBuf, 0, headLen, 0);

    const tailBuf = Buffer.alloc(maxTailBytes);
    const tailOffset = Math.max(headLen, stat.size - maxTailBytes);
    const tailRead = fs.readSync(fd, tailBuf, 0, maxTailBytes, tailOffset);

    return `${headBuf.subarray(0, headRead).toString('utf8')}\n${tailBuf.subarray(0, tailRead).toString('utf8')}`;
  } finally {
    fs.closeSync(fd);
  }
}

export function resolveAntigravityTranscriptFile(
  threadId: string,
  geminiRootOverride?: string,
): string | null {
  const cleanId = threadId.trim();
  if (!cleanId || !/^[a-zA-Z0-9._-]+$/.test(cleanId)) {
    return null;
  }
  const geminiRoot = geminiRootOverride ?? discoverGeminiRootDir();
  const candidates = [
    path.join(geminiRoot, 'antigravity-cli', 'brain', cleanId, '.system_generated', 'logs', 'transcript.jsonl'),
    path.join(geminiRoot, 'antigravity', 'brain', cleanId, '.system_generated', 'logs', 'transcript.jsonl'),
  ];
  return candidates.find((p) => fs.existsSync(p)) ?? null;
}

export function readNativeAntigravityEvents(
  threadId: string,
  geminiRootOverride?: string,
): TaskEventRecord[] {
  const transcriptPath = resolveAntigravityTranscriptFile(threadId, geminiRootOverride);
  if (!transcriptPath) {
    return [];
  }

  let rawText = '';
  try {
    rawText = readTranscriptWindow(transcriptPath);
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
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      continue;
    }

    const createdAt =
      typeof parsed['created_at'] === 'string'
        ? parsed['created_at']
        : new Date().toISOString();

    if (parsed['type'] === 'USER_INPUT' && typeof parsed['content'] === 'string') {
      const cleanUser = extractCleanUserRequest(parsed['content']);
      if (cleanUser) {
        events.push({
          id: nextId++,
          taskId,
          deskId: 'agy-lead',
          kind: 'system',
          visualState: 'done',
          summary: cleanUser.slice(0, 200),
          detail: cleanUser,
          createdAt,
        });
      }
      continue;
    }

    if (
      parsed['type'] === 'PLANNER_RESPONSE' &&
      typeof parsed['content'] === 'string' &&
      parsed['content'].trim().length > 0
    ) {
      const reply = parsed['content'].trim();
      events.push({
        id: nextId++,
        taskId,
        deskId: 'agy-lead',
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
