import { useEffect, useState } from 'react';
import { FolderGit2 } from 'lucide-react';
import type { NativeCodexSessionItem } from '@agent-studio/shared';
import type { StudioThemeMode } from '../theme/visualTokens.ts';

export function countProjectSessions(sessions: readonly NativeCodexSessionItem[]): number {
  const hasTag = sessions.some((s) => typeof s.matchesActiveWorkspace === 'boolean');
  if (!hasTag) {
    return sessions.length;
  }
  return sessions.filter((s) => s.matchesActiveWorkspace === true).length;
}

function extractFolderName(folderPath: string | null): string | null {
  if (!folderPath) {
    return null;
  }
  const normalized = folderPath.replace(/[\\/]+$/, '');
  const parts = normalized.split(/[\\/]/);
  return parts[parts.length - 1] || normalized;
}

export function NativeSessionList({
  sessions,
  activeWorkspaceName,
  isAntigravity,
  selectedThreadId,
  themeMode,
  onSelectSession,
}: {
  readonly sessions: readonly NativeCodexSessionItem[];
  readonly activeWorkspaceName?: string | null;
  readonly isAntigravity: boolean;
  readonly selectedThreadId: string | null;
  readonly themeMode: StudioThemeMode;
  readonly onSelectSession: (session: NativeCodexSessionItem) => void;
}) {
  const [scope, setScope] = useState<'project' | 'all'>('project');
  const isLight = themeMode === 'daylight';

  useEffect(() => {
    setScope('project');
  }, [activeWorkspaceName]);

  const hasTag = sessions.some((s) => typeof s.matchesActiveWorkspace === 'boolean');
  const projectSessions = hasTag
    ? sessions.filter((s) => s.matchesActiveWorkspace === true)
    : sessions;
  const visibleSessions = scope === 'project' ? projectSessions : sessions;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className={`inline-flex rounded-xl border p-0.5 text-[11px] font-bold ${
            isLight ? 'border-slate-200 bg-slate-100' : 'border-slate-800 bg-slate-950'
          }`}
        >
          <button
            type="button"
            onClick={() => setScope('project')}
            className={`rounded-lg px-2.5 py-1 cursor-pointer transition ${
              scope === 'project'
                ? isAntigravity
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'bg-emerald-600 text-white shadow-xs'
                : isLight
                  ? 'text-slate-600 hover:text-slate-900'
                  : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Dự án này ({projectSessions.length})
          </button>
          <button
            type="button"
            onClick={() => setScope('all')}
            className={`rounded-lg px-2.5 py-1 cursor-pointer transition ${
              scope === 'all'
                ? isAntigravity
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'bg-emerald-600 text-white shadow-xs'
                : isLight
                  ? 'text-slate-600 hover:text-slate-900'
                  : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Tất cả ({sessions.length})
          </button>
        </div>

        {activeWorkspaceName && scope === 'project' && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
            <FolderGit2 className="h-3 w-3" />
            {activeWorkspaceName}
          </span>
        )}
      </div>

      {visibleSessions.length === 0 ? (
        <div
          className={`rounded-xl border p-6 text-center text-xs ${
            isLight ? 'border-slate-200 bg-slate-50 text-slate-600' : 'border-slate-800 bg-slate-950/60 text-slate-400'
          }`}
        >
          {scope === 'project' ? (
            <div className="space-y-2">
              <p>
                Dự án <span className="font-bold">{activeWorkspaceName ?? 'đang mở'}</span> chưa có phiên lịch sử gốc nào.
              </p>
              {sessions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setScope('all')}
                  className="rounded-lg border border-sky-300 bg-white px-3 py-1 text-[11px] font-bold text-sky-700 hover:bg-sky-50 cursor-pointer"
                >
                  Xem tất cả phiên gần đây ({sessions.length})
                </button>
              )}
            </div>
          ) : (
            <p>Chưa phát hiện phiên lịch sử gốc nào trên máy.</p>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {visibleSessions.map((sess) => {
            const folderLabel = extractFolderName(sess.cwd);
            const isCliSource = sess.sourceBadge?.includes('CLI');
            return (
              <div
                key={sess.threadId}
                className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 text-xs ${
                  selectedThreadId === sess.threadId
                    ? 'border-sky-500 bg-sky-50/70'
                    : isLight
                      ? 'border-slate-200 bg-slate-50'
                      : 'border-slate-800 bg-slate-950/60'
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="font-bold truncate" title={sess.title}>
                    {sess.title}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                    {sess.sourceBadge && (
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                          isCliSource
                            ? isLight
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-emerald-950 text-emerald-300'
                            : isLight
                              ? 'bg-sky-100 text-sky-800'
                              : 'bg-sky-950 text-sky-300'
                        }`}
                      >
                        {sess.sourceBadge}
                      </span>
                    )}
                    {folderLabel && (
                      <span className="truncate font-medium" title={sess.cwd ?? undefined}>
                        {folderLabel}
                      </span>
                    )}
                    <span>· {new Date(sess.updatedAt).toLocaleString('vi-VN')}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectSession(sess)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold text-white shrink-0 cursor-pointer ${
                    isAntigravity ? 'bg-sky-600 hover:bg-sky-500' : 'bg-emerald-600 hover:bg-emerald-500'
                  }`}
                >
                  Tiếp tục
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
