import type { TaskEventRecord } from '@agent-studio/shared';
import type { StudioThemeMode } from '../theme/visualTokens.ts';
import { ChatMarkdown } from './ChatMarkdown.tsx';
import { MediaPreviewStrip } from './MediaPreviewStrip.tsx';

const KIND_STYLE_LIGHT: Record<TaskEventRecord['kind'], { badge: string; label: string }> = {
  status: { badge: 'bg-slate-200 text-slate-700', label: 'TRẠNG THÁI' },
  thought: { badge: 'bg-sky-100 text-sky-800', label: 'SUY LUẬN' },
  read: { badge: 'bg-blue-100 text-blue-800', label: 'ĐỌC CODE' },
  edit: { badge: 'bg-violet-100 text-violet-800', label: 'SỬA FILE' },
  command: { badge: 'bg-teal-100 text-teal-800', label: 'CHẠY LỆNH' },
  message: { badge: 'bg-emerald-100 text-emerald-800', label: 'TRẢ LỜI' },
  error: { badge: 'bg-rose-100 text-rose-800', label: 'CẢNH BÁO' },
  system: { badge: 'bg-indigo-100 text-indigo-800', label: 'SẾP' },
};

const KIND_STYLE_DARK: Record<TaskEventRecord['kind'], { badge: string; label: string }> = {
  status: { badge: 'bg-slate-800 text-slate-300', label: 'TRẠNG THÁI' },
  thought: { badge: 'bg-sky-950 text-sky-300', label: 'SUY LUẬN' },
  read: { badge: 'bg-blue-950 text-blue-300', label: 'ĐỌC CODE' },
  edit: { badge: 'bg-purple-950 text-purple-300', label: 'SỬA FILE' },
  command: { badge: 'bg-teal-950 text-teal-300', label: 'CHẠY LỆNH' },
  message: { badge: 'bg-emerald-950 text-emerald-300', label: 'TRẢ LỜI' },
  error: { badge: 'bg-rose-950 text-rose-300', label: 'CẢNH BÁO' },
  system: { badge: 'bg-indigo-950 text-indigo-300', label: 'SẾP' },
};

function isInterruptNotice(ev: TaskEventRecord): boolean {
  return ev.summary.startsWith('Anh đã bấm NGẮT');
}

function unwrapLegacySteerPrompt(ev: TaskEventRecord): string {
  if (ev.detail && ev.detail.trim().length > 0) {
    return ev.detail;
  }
  const match = /^Chỉ đạo nắn hướng mới:\s*"([\s\S]+)"$/.exec(ev.summary.trim());
  return match?.[1] ?? ev.summary;
}

function cleanShellSummaryText(summary: string): string {
  return summary.replace(
    /((?:Đang chạy lệnh|Hoàn tất lệnh|Lỗi lệnh|Đang đọc\/tra cứu):\s*)"?(?:[A-Za-z]:(?:\\\\|\\|\/)[^"]*?(?:\\\\|\\|\/))?(?:powershell|pwsh|cmd)(?:\.exe)?"?\s+(?:-(?:NoLogo|NoProfile|NonInteractive|ExecutionPolicy\s+\S+)\s+)*(?:-Command|-c|\/c)\s+['"]?/i,
    '$1',
  );
}

export function coalesceDisplayEvents(
  events: readonly TaskEventRecord[],
  fallbackInitialPrompt?: string,
): TaskEventRecord[] {
  const result: TaskEventRecord[] = [];
  let i = 0;

  while (i < events.length) {
    const ev = events[i]!;

    // Collapse legacy consecutive token-delta `message` fragments
    if (ev.kind === 'message') {
      const run: TaskEventRecord[] = [ev];
      let j = i + 1;
      while (j < events.length && events[j]!.kind === 'message') {
        run.push(events[j]!);
        j += 1;
      }

      if (run.length === 1) {
        result.push(ev);
      } else {
        const last = run[run.length - 1]!;
        const preceding = run.slice(0, -1);
        const firstPrefix = (preceding[0]?.detail ?? preceding[0]?.summary ?? '').trim().slice(0, 12);
        const lastBody = (last.detail ?? last.summary).trim();
        const precedingLen = preceding.reduce(
          (acc, item) => acc + (item.detail ?? item.summary).length,
          0,
        );

        if (
          firstPrefix.length > 0 &&
          lastBody.startsWith(firstPrefix) &&
          lastBody.length >= Math.floor(precedingLen * 0.8)
        ) {
          result.push(last);
        } else {
          const combined = run.map((item) => item.detail ?? item.summary).join('');
          result.push({
            ...last,
            summary: combined.slice(0, 200),
            detail: combined,
          });
        }
      }
      i = j;
      continue;
    }

    // Collapse adjacent duplicate tool calls (e.g. legacy ACTIVE + DONE rows with identical summary)
    const prev = result[result.length - 1];
    if (
      prev &&
      (ev.kind === 'read' || ev.kind === 'edit' || ev.kind === 'command') &&
      prev.kind === ev.kind &&
      prev.summary === ev.summary
    ) {
      result[result.length - 1] = ev;
      i += 1;
      continue;
    }

    // Collapse adjacent duplicate error alerts (e.g. CLI result error + stderr exit error)
    if (prev && prev.kind === 'error' && ev.kind === 'error') {
      const a = (prev.detail ?? prev.summary).replace(/^error:\s*/i, '').trim();
      const b = (ev.detail ?? ev.summary).replace(/^error:\s*/i, '').trim();
      if (a && b && (a.includes(b) || b.includes(a))) {
        i += 1;
        continue;
      }
    }

    // Drop legacy duplicate trailing `status` card whose summary repeats preceding `message`
    if (
      prev &&
      prev.kind === 'message' &&
      ev.kind === 'status' &&
      ev.visualState === 'done'
    ) {
      const prevBody = (prev.detail ?? prev.summary).replace(/\s+/g, ' ').trim();
      const statusHead = ev.summary.replace(/\s+/g, ' ').trim().slice(0, 40);
      if (statusHead.length >= 16 && prevBody.startsWith(statusHead)) {
        i += 1;
        continue;
      }
    }

    result.push(ev);
    i += 1;
  }

  // Legacy prompt recovery: ensure first user prompt appears as opening bubble if absent
  const cleanFallback = fallbackInitialPrompt?.split('\n\n[NẮN HƯỚNG]:')[0]?.trim();
  if (cleanFallback && (result.length === 0 || result[0]!.kind !== 'system')) {
    const first = result[0];
    result.unshift({
      id: -1,
      taskId: first?.taskId ?? 'initial',
      deskId: first?.deskId ?? 'agy-lead',
      kind: 'system',
      visualState: 'thinking',
      summary: cleanFallback.slice(0, 200),
      detail: cleanFallback,
      createdAt: first?.createdAt ?? new Date().toISOString(),
    });
  }

  return result;
}

function ActivityRow({
  ev,
  isLight,
  themeMode,
}: {
  readonly ev: TaskEventRecord;
  readonly isLight: boolean;
  readonly themeMode: StudioThemeMode;
}) {
  const style = isLight ? KIND_STYLE_LIGHT[ev.kind] : KIND_STYLE_DARK[ev.kind];
  const cleanedSummary = cleanShellSummaryText(ev.summary);
  const hasExtraDetail = Boolean(ev.detail && ev.detail.trim() && ev.detail !== ev.summary);
  const showToolArtifacts = (ev.kind === 'edit' || ev.kind === 'command') && Boolean(ev.detail);
  const isFailedCmd = ev.visualState === 'error';

  return (
    <div
      className={`rounded-xl border px-2.5 py-1.5 text-[11px] ${
        isFailedCmd
          ? isLight
            ? 'border-rose-200 bg-rose-50/70 text-rose-900'
            : 'border-rose-900/70 bg-rose-950/40 text-rose-200'
          : isLight
            ? 'border-slate-200/90 bg-slate-50/80 text-slate-700'
            : 'border-slate-800/80 bg-slate-950/50 text-slate-300'
      }`}
    >
      <div className="flex items-center gap-2">
        <span
          className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-extrabold ${style.badge}`}
        >
          {style.label}
        </span>
        <span className="min-w-0 flex-1 truncate font-medium" title={cleanedSummary}>
          {cleanedSummary}
        </span>
        <span className="shrink-0 text-[10px] text-slate-400">
          {new Date(ev.createdAt).toLocaleTimeString('vi-VN')}
        </span>
      </div>
      {showToolArtifacts && ev.detail && (
        <MediaPreviewStrip
          content={ev.detail}
          renderedInlineImages={new Set()}
          themeMode={themeMode}
        />
      )}
      {hasExtraDetail && (
        <details className="mt-1">
          <summary className="cursor-pointer text-[10px] font-semibold text-sky-600 hover:underline">
            Chi tiết
          </summary>
          <pre
            className={`mt-1 max-h-48 overflow-auto rounded-lg p-2 font-mono text-[10px] whitespace-pre-wrap ${
              isLight ? 'border border-slate-200 bg-white text-slate-800' : 'bg-slate-900 text-slate-300'
            }`}
          >
            {ev.detail}
          </pre>
        </details>
      )}
    </div>
  );
}

type FeedRenderSegment =
  | { readonly type: 'single'; readonly event: TaskEventRecord; readonly isLast: boolean }
  | { readonly type: 'activity-group'; readonly collapsed: readonly TaskEventRecord[] };

function isCollapsibleActivity(ev: TaskEventRecord): boolean {
  if (ev.kind === 'message') {
    return false;
  }
  if (ev.kind === 'error') {
    // Collapse legacy mid-turn tool probe warnings (visualState === 'thinking'),
    // while keeping real terminal errors ('error') and Zone Lock alerts ('waiting_approval') prominent.
    return ev.visualState === 'thinking';
  }
  if (ev.kind === 'system' && !isInterruptNotice(ev)) {
    return false;
  }
  return true;
}

function buildFeedSegments(displayEvents: readonly TaskEventRecord[]): FeedRenderSegment[] {
  const segments: FeedRenderSegment[] = [];
  let i = 0;

  while (i < displayEvents.length) {
    const ev = displayEvents[i]!;
    if (!isCollapsibleActivity(ev)) {
      segments.push({ type: 'single', event: ev, isLast: i === displayEvents.length - 1 });
      i += 1;
      continue;
    }

    const run: Array<{ ev: TaskEventRecord; idx: number }> = [];
    while (i < displayEvents.length && isCollapsibleActivity(displayEvents[i]!)) {
      run.push({ ev: displayEvents[i]!, idx: i });
      i += 1;
    }

    if (run.length >= 4) {
      const collapsed = run.slice(0, run.length - 2).map((item) => item.ev);
      const tail = run.slice(run.length - 2);
      segments.push({ type: 'activity-group', collapsed });
      for (const item of tail) {
        segments.push({
          type: 'single',
          event: item.ev,
          isLast: item.idx === displayEvents.length - 1,
        });
      }
    } else {
      for (const item of run) {
        segments.push({
          type: 'single',
          event: item.ev,
          isLast: item.idx === displayEvents.length - 1,
        });
      }
    }
  }

  return segments;
}

export function TaskEventFeed({
  events,
  initialPrompt,
  isRunning = false,
  themeMode,
}: {
  readonly events: readonly TaskEventRecord[];
  readonly initialPrompt?: string;
  readonly isRunning?: boolean;
  readonly themeMode: StudioThemeMode;
}) {
  const isLight = themeMode === 'daylight';
  const displayEvents = coalesceDisplayEvents(events, initialPrompt);
  const segments = buildFeedSegments(displayEvents);

  return (
    <div className="space-y-2.5">
      {segments.map((seg, segIdx) => {
        if (seg.type === 'activity-group') {
          const firstId = seg.collapsed[0]?.id ?? segIdx;
          return (
            <details
              key={`grp-${firstId}`}
              className={`rounded-xl border px-3 py-1.5 text-[11px] ${
                isLight
                  ? 'border-slate-200 bg-slate-100/70 text-slate-600'
                  : 'border-slate-800 bg-slate-950/60 text-slate-400'
              }`}
            >
              <summary className="cursor-pointer font-semibold select-none hover:text-sky-600">
                Đã thực hiện {seg.collapsed.length} bước đọc code &amp; chạy lệnh trước đó (bấm để xem)
              </summary>
              <div className="mt-2 space-y-1.5">
                {seg.collapsed.map((ev) => (
                  <ActivityRow key={ev.id} ev={ev} isLight={isLight} themeMode={themeMode} />
                ))}
              </div>
            </details>
          );
        }

        const ev = seg.event;
        const isLast = seg.isLast;

        // 1. User / Auto-Wake message bubble
        if (ev.kind === 'system' && !isInterruptNotice(ev)) {
          const userText = unwrapLegacySteerPrompt(ev);
          const isAutoWake = userText.startsWith('[AUTO-WAKE TỪ VĂN PHÒNG AGENTS');
          return (
            <div
              key={ev.id}
              className={`rounded-2xl border px-3.5 py-2.5 ${
                isAutoWake
                  ? isLight
                    ? 'border-emerald-200 bg-emerald-50/80 text-slate-900'
                    : 'border-emerald-800/70 bg-emerald-950/35 text-slate-100'
                  : isLight
                    ? 'border-sky-200 bg-sky-50/90 text-slate-900'
                    : 'border-sky-800/70 bg-sky-950/50 text-slate-100'
              }`}
            >
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span
                  className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold ${
                    isAutoWake
                      ? isLight
                        ? 'bg-emerald-200/80 text-emerald-900'
                        : 'bg-emerald-900 text-emerald-200'
                      : isLight
                        ? 'bg-sky-200/80 text-sky-900'
                        : 'bg-sky-900 text-sky-200'
                  }`}
                >
                  {isAutoWake ? 'AUTO-WAKE · CODEX' : 'SẾP'}
                </span>
                <span className="text-[10px] text-slate-500">
                  {new Date(ev.createdAt).toLocaleTimeString('vi-VN')}
                </span>
              </div>
              <ChatMarkdown content={userText} themeMode={themeMode} />
            </div>
          );
        }

        // 2. Assistant reply card (Full Markdown rendered directly)
        if (ev.kind === 'message') {
          const isStreamingNow = isRunning && isLast && ev.visualState !== 'done';
          const body = ev.detail && ev.detail.trim().length > 0 ? ev.detail : ev.summary;
          return (
            <div
              key={ev.id}
              className={`rounded-2xl border px-4 py-3 shadow-xs ${
                isLight
                  ? 'border-slate-200 bg-white text-slate-900'
                  : 'border-slate-700/80 bg-slate-900/90 text-slate-100'
              }`}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[9px] font-extrabold ${
                    isStreamingNow
                      ? 'bg-sky-100 text-sky-800 animate-pulse'
                      : isLight
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-emerald-950 text-emerald-300'
                  }`}
                >
                  {isStreamingNow ? 'ĐANG TRẢ LỜI…' : 'TRẢ LỜI'}
                </span>
                <span className="text-[10px] text-slate-500">
                  {new Date(ev.createdAt).toLocaleTimeString('vi-VN')}
                </span>
              </div>
              <ChatMarkdown content={body} themeMode={themeMode} />
            </div>
          );
        }

        // 3. Error / Warning alert card
        if (ev.kind === 'error') {
          return (
            <div
              key={ev.id}
              className={`rounded-xl border px-3 py-2 text-xs ${
                isLight
                  ? 'border-rose-300 bg-rose-50 text-rose-900'
                  : 'border-rose-800 bg-rose-950/50 text-rose-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="rounded bg-rose-200/80 px-1.5 py-0.5 text-[9px] font-extrabold text-rose-900">
                  CẢNH BÁO
                </span>
                <span className="text-[10px] opacity-70">
                  {new Date(ev.createdAt).toLocaleTimeString('vi-VN')}
                </span>
              </div>
              <div className="mt-1 font-semibold whitespace-pre-wrap">
                {ev.detail || ev.summary}
              </div>
            </div>
          );
        }

        // 4. Single compact activity step
        return <ActivityRow key={ev.id} ev={ev} isLight={isLight} themeMode={themeMode} />;
      })}
    </div>
  );
}
