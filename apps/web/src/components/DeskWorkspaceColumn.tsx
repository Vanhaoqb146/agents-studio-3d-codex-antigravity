import { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  FileDiff,
  History,
  Lock,
  MessageSquare,
  OctagonX,
  Plus,
} from 'lucide-react';
import type { DeskId } from '@agent-studio/shared';
import { useDeskSessionState } from '../hooks/useDeskSessionState.ts';
import { useStudioStore } from '../state/studioStore.ts';
import { VISUAL_STATE_THEMES, getPillClass } from '../theme/visualTokens.ts';
import { CodexComposer } from './CodexComposer.tsx';
import { DiffViewerPanel } from './DiffViewerPanel.tsx';
import { NativeSessionList } from './NativeSessionList.tsx';
import { TaskEventFeed } from './TaskEventFeed.tsx';

interface DeskWorkspaceColumnProps {
  readonly deskId: DeskId;
  readonly headerExtra?: React.ReactNode;
}

export function DeskWorkspaceColumn({
  deskId,
  headerExtra,
}: DeskWorkspaceColumnProps) {
  const themeMode = useStudioStore((s) => s.themeMode);
  const activeWorkspace = useStudioStore((s) => s.activeWorkspace);
  const desks = useStudioStore((s) => s.desks);
  const diffByTaskId = useStudioStore((s) => s.diffByTaskId);
  const loadTaskDiff = useStudioStore((s) => s.loadTaskDiff);
  const interruptTask = useStudioStore((s) => s.interruptTask);
  const toggleContextDrawer = useStudioStore((s) => s.toggleContextDrawer);

  const feedEndRef = useRef<HTMLDivElement>(null);
  const isLight = themeMode === 'daylight';
  const desk = desks.find((d) => d.definition.id === deskId) ?? null;

  const {
    tab,
    setTab,
    isAntigravity,
    deskTasks,
    activeTask,
    events,
    coalescedCount,
    nativeSessions,
    projectSessionCount,
    isNewSession,
    setIsNewSession,
    setViewedTaskId,
    resumeThreadId,
    setResumeThreadId,
    resumeSessionTitle,
    setResumeSessionTitle,
    resumeSourceBadge,
    setResumeSourceBadge,
    isLoadingNativeHistory,
    loadingDiff,
    setLoadingDiff,
    selectNativeSession,
  } = useDeskSessionState(deskId, desk);

  const lastEventTailLen = events[events.length - 1]?.detail?.length ?? 0;

  useEffect(() => {
    if (tab === 'stream') {
      feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [events.length, lastEventTailLen, tab, resumeThreadId]);

  if (!desk) {
    return null;
  }

  const theme = VISUAL_STATE_THEMES[desk.visualState];
  const isRunning = activeTask?.status === 'running';
  const canSteer =
    !isNewSession &&
    activeTask &&
    !resumeThreadId &&
    (activeTask.status === 'interrupted' ||
      activeTask.status === 'completed' ||
      activeTask.status === 'failed');

  return (
    <section
      className={`flex h-full flex-col overflow-hidden rounded-2xl border ${
        isLight
          ? 'border-slate-300 bg-white text-slate-900 shadow-sm'
          : 'border-slate-800 bg-slate-900/95 text-slate-100'
      }`}
    >
      {/* Header */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 ${
          isLight
            ? isAntigravity
              ? 'border-slate-200 bg-sky-50/75'
              : 'border-slate-200 bg-emerald-50/60'
            : 'border-slate-800 bg-slate-950/60'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="rounded px-1.5 py-0.5 text-[10px] font-extrabold"
            style={{
              backgroundColor: `${desk.definition.accentHex}1f`,
              color: desk.definition.accentHex,
            }}
          >
            {desk.definition.badgeLabel}
          </span>
          <h2 className="text-sm font-bold">{desk.definition.title}</h2>
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getPillClass(theme, themeMode)}`}
          >
            {theme.label}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {headerExtra}

          {isAntigravity && (
            <button
              type="button"
              onClick={() => toggleContextDrawer(true)}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                isLight
                  ? 'border-sky-300 bg-white text-sky-700 hover:bg-sky-50'
                  : 'border-slate-700 bg-slate-800 text-sky-300'
              }`}
            >
              <Lock className="h-3 w-3" />
              Ngữ cảnh ({desk.lockedPaths.length})
            </button>
          )}

          {isRunning && activeTask && (
            <button
              type="button"
              onClick={() => void interruptTask(activeTask.id, false)}
              className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white shadow hover:bg-rose-500 cursor-pointer"
            >
              <OctagonX className="h-3.5 w-3.5" />
              NGẮT NGAY
            </button>
          )}
        </div>
      </div>

      {/* Session switcher + New session toggle */}
      {deskTasks.length > 0 && (
        <div
          className={`flex items-center gap-2 border-b px-4 py-1.5 ${
            isLight ? 'border-slate-200 bg-slate-100/60' : 'border-slate-800 bg-slate-950/50'
          }`}
        >
          <select
            aria-label="Chọn phiên hội thoại"
            value={isNewSession ? '' : (activeTask?.id ?? '')}
            onChange={(e) => {
              if (!e.target.value) {
                setIsNewSession(true);
              } else {
                setIsNewSession(false);
                setViewedTaskId(e.target.value);
              }
              setResumeThreadId(null);
              setResumeSessionTitle(null);
              setResumeSourceBadge(null);
            }}
            className={`flex-1 truncate rounded-lg border px-2 py-1 text-[11px] font-semibold focus:border-sky-500 focus:outline-none ${
              isLight
                ? 'border-slate-300 bg-white text-slate-900'
                : 'border-slate-800 bg-slate-900 text-slate-200'
            }`}
          >
            {isNewSession && <option value="">+ Phiên trò chuyện mới</option>}
            {deskTasks.map((t) => (
              <option key={t.id} value={t.id}>
                [{t.status.toUpperCase()}] {t.title}
              </option>
            ))}
          </select>

          {!isRunning && (
            <button
              type="button"
              onClick={() => {
                setIsNewSession((prev) => !prev);
                setResumeThreadId(null);
                setResumeSessionTitle(null);
                setResumeSourceBadge(null);
                setTab('stream');
              }}
              className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold cursor-pointer ${
                isNewSession
                  ? 'border-sky-500 bg-sky-600 text-white'
                  : isLight
                    ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    : 'border-slate-700 bg-slate-800 text-slate-200'
              }`}
            >
              <Plus className="h-3 w-3" />
              Phiên mới
            </button>
          )}
        </div>
      )}

      {activeTask && activeTask.conflictFiles.length > 0 && (
        <div className="flex items-center gap-2 bg-rose-600 px-4 py-1.5 text-xs font-bold text-white">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>Cảnh báo chạm vùng file bị khóa: {activeTask.conflictFiles.join(', ')}</span>
        </div>
      )}

      {/* Sub-tabs */}
      <div
        className={`flex gap-4 border-b px-4 pt-2 text-xs ${
          isLight ? 'border-slate-200' : 'border-slate-800'
        }`}
      >
        {[
          { id: 'stream' as const, label: `Hội thoại (${coalescedCount})`, icon: MessageSquare },
          {
            id: 'diff' as const,
            label: `Git Diff (${activeTask?.gitSummary.changedFiles.length ?? 0})`,
            icon: FileDiff,
          },
          {
            id: 'native' as const,
            label: `${isAntigravity ? 'Phiên Antigravity gốc' : 'Phiên Codex gốc'} (${projectSessionCount})`,
            icon: History,
          },
        ].map((t) => {
          const Icon = t.icon;
          const activeBorder = isAntigravity
            ? 'border-sky-600 text-sky-600'
            : 'border-emerald-600 text-emerald-600';
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 border-b-2 pb-2 font-bold cursor-pointer ${
                tab === t.id ? activeBorder : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-4">
        {tab === 'stream' && (
          <div className="space-y-2.5">
            {activeTask ? (
              <>
                <TaskEventFeed
                  events={events}
                  initialPrompt={activeTask.prompt}
                  isRunning={Boolean(isRunning)}
                  themeMode={themeMode}
                />
                <div ref={feedEndRef} />
              </>
            ) : resumeThreadId ? (
              isLoadingNativeHistory ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  Đang nạp lại toàn bộ lịch sử hội thoại của phiên gốc…
                </div>
              ) : (
                <>
                  <div
                    className={`rounded-xl border px-3 py-2 text-[11px] font-semibold ${
                      isLight
                        ? 'border-sky-200 bg-sky-50 text-sky-800'
                        : 'border-sky-800 bg-sky-950/50 text-sky-200'
                    }`}
                  >
                    Lịch sử phiên gốc ({resumeSourceBadge ?? 'Gốc'}):{' '}
                    <span className="font-bold">{resumeSessionTitle ?? resumeThreadId.slice(0, 12)}</span>
                    {' — '}nhập tin nhắn bên dưới để trò chuyện nối tiếp ngay!
                  </div>
                  {events.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-500">
                      Phiên gốc này chưa có tin nhắn văn bản — nhập yêu cầu bên dưới để nối tiếp.
                    </div>
                  ) : (
                    <TaskEventFeed events={events} themeMode={themeMode} />
                  )}
                  <div ref={feedEndRef} />
                </>
              )
            ) : (
              <div className="py-12 text-center text-xs text-slate-500">
                {isNewSession
                  ? 'Phiên mới sẵn sàng — chọn Model và nhập yêu cầu ở khung bên dưới.'
                  : 'Sẵn sàng nhận lệnh — gõ yêu cầu ở bên dưới hoặc chọn nối tiếp một phiên gốc ở tab bên cạnh.'}
              </div>
            )}
          </div>
        )}

        {tab === 'diff' && activeTask && (
          <DiffViewerPanel
            task={activeTask}
            themeMode={themeMode}
            diffText={diffByTaskId[activeTask.id]}
            loading={loadingDiff}
            onRefresh={() => {
              setLoadingDiff(true);
              void loadTaskDiff(activeTask.id).finally(() => setLoadingDiff(false));
            }}
          />
        )}

        {tab === 'native' && (
          <NativeSessionList
            sessions={nativeSessions}
            activeWorkspaceName={activeWorkspace?.name}
            isAntigravity={isAntigravity}
            selectedThreadId={resumeThreadId}
            themeMode={themeMode}
            onSelectSession={(sess) => {
              void selectNativeSession(sess);
            }}
          />
        )}
      </div>

      {/* Interactive Composer Footer */}
      <div
        className={`border-t p-3 ${
          isLight ? 'border-slate-200 bg-slate-50' : 'border-slate-800 bg-slate-950/90'
        }`}
      >
        {isRunning ? (
          <div className="flex items-center justify-between rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-800">
            <span>Đang thực thi trực tiếp — bấm NGẮT NGAY ở góc phải nếu cần dừng và nắn hướng.</span>
          </div>
        ) : (
          <>
            {resumeThreadId && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-sky-700">
                <span className="truncate">
                  Đang nối tiếp: {resumeSessionTitle ?? `${resumeThreadId.slice(0, 12)}…`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setResumeThreadId(null);
                    setResumeSessionTitle(null);
                    setResumeSourceBadge(null);
                  }}
                  className="shrink-0 underline cursor-pointer"
                >
                  Hủy nối tiếp
                </button>
              </div>
            )}
            <CodexComposer
              deskId={deskId}
              resumeThreadId={resumeThreadId}
              activeTaskIdForSteer={canSteer && activeTask ? activeTask.id : null}
              compact
              onSubmitted={() => {
                setIsNewSession(false);
                setViewedTaskId(null);
                setResumeThreadId(null);
                setResumeSessionTitle(null);
                setResumeSourceBadge(null);
              }}
            />
          </>
        )}
      </div>
    </section>
  );
}
