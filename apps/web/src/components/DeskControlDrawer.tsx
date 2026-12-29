import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  FileDiff,
  GitMerge,
  History,
  Maximize2,
  MessageSquare,
  Minimize2,
  OctagonX,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useStudioStore } from '../state/studioStore.ts';
import { useDeskSessionState } from '../hooks/useDeskSessionState.ts';
import { VISUAL_STATE_THEMES, getPillClass } from '../theme/visualTokens.ts';
import { CodexComposer } from './CodexComposer.tsx';
import { DeskQuickSwitcher } from './DeskQuickSwitcher.tsx';
import { DiffViewerPanel } from './DiffViewerPanel.tsx';
import { NativeSessionList } from './NativeSessionList.tsx';
import { TaskEventFeed } from './TaskEventFeed.tsx';

export function DeskControlDrawer() {
  const selectedDeskId = useStudioStore((s) => s.selectedDeskId);
  const themeMode = useStudioStore((s) => s.themeMode);
  const activeWorkspace = useStudioStore((s) => s.activeWorkspace);
  const desks = useStudioStore((s) => s.desks);
  const diffByTaskId = useStudioStore((s) => s.diffByTaskId);

  const selectDesk = useStudioStore((s) => s.selectDesk);
  const toggleContextDrawer = useStudioStore((s) => s.toggleContextDrawer);
  const loadTaskDiff = useStudioStore((s) => s.loadTaskDiff);
  const interruptTask = useStudioStore((s) => s.interruptTask);
  const sendToCrossReview = useStudioStore((s) => s.sendToCrossReview);
  const discardWorktree = useStudioStore((s) => s.discardWorktree);
  const mergeWorktree = useStudioStore((s) => s.mergeWorktree);
  const resetDesk = useStudioStore((s) => s.resetDesk);
  const setBanner = useStudioStore((s) => s.setBanner);

  const [busyAction, setBusyAction] = useState(false);
  const [panelWidth, setPanelWidth] = useState(470);
  const feedEndRef = useRef<HTMLDivElement>(null);

  const startResizeDrag = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = panelWidth;
    const onMove = (ev: MouseEvent) => {
      const delta = startX - ev.clientX;
      const maxAllowed = Math.min(760, Math.floor(window.innerWidth * 0.58));
      setPanelWidth(Math.max(360, Math.min(maxAllowed, startWidth + delta)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const isLight = themeMode === 'daylight';
  const desk = desks.find((d) => d.definition.id === selectedDeskId) ?? null;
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
  } = useDeskSessionState(selectedDeskId, desk);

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
  const isTaskRunning = activeTask?.status === 'running';
  const canSteer =
    !resumeThreadId &&
    activeTask &&
    (activeTask.status === 'interrupted' ||
      activeTask.status === 'completed' ||
      activeTask.status === 'failed');
  const hasActiveWorktree =
    activeTask &&
    Boolean(activeTask.gitSummary.worktreePath) &&
    activeTask.status !== 'discarded' &&
    activeTask.status !== 'merged';

  const runAction = async (fn: () => Promise<void>) => {
    setBusyAction(true);
    try {
      await fn();
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Thao tác thất bại',
      });
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <aside
      style={{ width: `${panelWidth}px` }}
      className={`relative z-20 flex h-full max-w-[60vw] shrink-0 flex-col overflow-hidden border-l shadow-xl ${
        isLight
          ? 'border-slate-300 bg-white text-slate-900'
          : 'border-slate-800 bg-slate-900 text-slate-100'
      }`}
    >
      {/* Left edge drag-to-resize handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        title="Kéo sang trái/phải để thay đổi độ rộng khung chat"
        onMouseDown={startResizeDrag}
        className="absolute inset-y-0 left-0 z-30 w-1.5 cursor-col-resize transition-colors hover:bg-sky-500/40"
      />

      {/* Quick 3-Desk Switcher Strip */}
      <DeskQuickSwitcher
        desks={desks}
        activeDeskId={desk.definition.id}
        themeMode={themeMode}
        onSelectDesk={selectDesk}
      />

      <div
        className={`flex items-start justify-between gap-3 border-b px-4 py-2.5 ${
          isLight ? 'border-slate-200 bg-slate-50/90' : 'border-slate-800'
        }`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="rounded px-1.5 py-0.5 text-[10px] font-extrabold"
              style={{
                backgroundColor: `${desk.definition.accentHex}1f`,
                color: desk.definition.accentHex,
              }}
            >
              {desk.definition.badgeLabel}
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getPillClass(theme, themeMode)}`}
            >
              {theme.label}
            </span>
          </div>
          <h2 className="mt-1 text-sm font-bold">{desk.definition.title}</h2>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isAntigravity && (
            <button
              type="button"
              onClick={() => toggleContextDrawer(true)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold cursor-pointer ${
                isLight
                  ? 'border-sky-300 bg-sky-50 text-sky-700 hover:bg-sky-100'
                  : 'border-slate-700 bg-slate-800 text-sky-300'
              }`}
              title="Mở Bộ nhớ Ngữ cảnh Chung & Khóa vùng file"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Ngữ cảnh
            </button>
          )}
          {!theme.isBusy && desk.visualState !== 'idle' && (
            <button
              type="button"
              onClick={() => void runAction(() => resetDesk(desk.definition.id))}
              className={`rounded-lg border p-1.5 cursor-pointer ${
                isLight
                  ? 'border-slate-300 bg-white text-slate-600 hover:text-sky-600'
                  : 'border-slate-700 bg-slate-800 text-slate-300 hover:text-sky-300'
              }`}
              title="Đưa đèn trạng thái bàn về Sẵn sàng"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setPanelWidth((w) => (w >= 580 ? 460 : 640))}
            className={`rounded-lg p-1.5 cursor-pointer ${
              isLight ? 'text-slate-500 hover:bg-slate-200' : 'text-slate-400 hover:bg-slate-800'
            }`}
            title={panelWidth >= 580 ? 'Thu gọn khung chat' : 'Mở rộng khung chat'}
          >
            {panelWidth >= 580 ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => selectDesk(null)}
            className={`rounded-lg p-1.5 cursor-pointer ${
              isLight ? 'text-slate-500 hover:bg-slate-200' : 'text-slate-400 hover:bg-slate-800'
            }`}
            title="Đóng khung chat để xem toàn màn hình 3D (Esc)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {deskTasks.length > 0 && (
        <div
          className={`flex items-center justify-between gap-2 border-b px-4 py-2 ${
            isLight ? 'border-slate-200 bg-slate-100/70' : 'border-slate-800 bg-slate-950/50'
          }`}
        >
          <select
            aria-label="Chọn phiên nhiệm vụ của bàn"
            value={isNewSession ? '' : (activeTask?.id ?? '')}
            onChange={(e) => {
              if (!e.target.value) {
                setIsNewSession(true);
              } else {
                setIsNewSession(false);
                setViewedTaskId(e.target.value);
              }
              setResumeThreadId(null);
            }}
            className={`flex-1 truncate rounded-lg border px-2.5 py-1 text-xs font-semibold focus:border-sky-500 focus:outline-none ${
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

          {!isTaskRunning && (
            <button
              type="button"
              onClick={() => {
                setIsNewSession((prev) => !prev);
                setResumeThreadId(null);
                setTab('stream');
              }}
              className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                isNewSession
                  ? 'border-sky-500 bg-sky-600 text-white'
                  : isLight
                    ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    : 'border-slate-700 bg-slate-800 text-slate-200'
              }`}
              title="Bắt đầu một hội thoại mới trên bàn này"
            >
              <Plus className="h-3.5 w-3.5" />
              Phiên mới
            </button>
          )}

          {isTaskRunning && activeTask && (
            <button
              type="button"
              disabled={busyAction}
              onClick={() => void runAction(() => interruptTask(activeTask.id, false))}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white shadow hover:bg-rose-500 cursor-pointer"
            >
              <OctagonX className="h-4 w-4" />
              NGẮT NGAY
            </button>
          )}
        </div>
      )}

      {activeTask && activeTask.conflictFiles.length > 0 && (
        <div className="flex items-center gap-2 bg-rose-600 px-4 py-2 text-xs font-bold text-white">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>Chạm vào vùng file bị khóa: {activeTask.conflictFiles.join(', ')}</span>
        </div>
      )}

      <div
        className={`flex gap-4 border-b px-4 pt-2 text-xs ${
          isLight ? 'border-slate-200' : 'border-slate-800'
        }`}
      >
        <button
          type="button"
          onClick={() => setTab('stream')}
          className={`inline-flex items-center gap-1.5 border-b-2 pb-2 font-bold cursor-pointer ${
            tab === 'stream' ? 'border-sky-600 text-sky-600' : 'border-transparent text-slate-500'
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5" />
          Hội thoại ({coalescedCount})
        </button>
        <button
          type="button"
          onClick={() => setTab('diff')}
          className={`inline-flex items-center gap-1.5 border-b-2 pb-2 font-bold cursor-pointer ${
            tab === 'diff' ? 'border-sky-600 text-sky-600' : 'border-transparent text-slate-500'
          }`}
        >
          <FileDiff className="h-3.5 w-3.5" />
          Git Diff ({activeTask?.gitSummary.changedFiles.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab('native')}
          className={`inline-flex items-center gap-1.5 border-b-2 pb-2 font-bold cursor-pointer ${
            tab === 'native' ? 'border-sky-600 text-sky-600' : 'border-transparent text-slate-500'
          }`}
        >
          <History className="h-3.5 w-3.5" />
          {isAntigravity ? 'Phiên Antigravity gốc' : 'Phiên Codex gốc'} ({projectSessionCount})
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {tab === 'stream' && (
          <div className="space-y-2.5">
            {activeTask ? (
              <>
                <TaskEventFeed
                  events={events}
                  initialPrompt={activeTask.prompt}
                  isRunning={Boolean(isTaskRunning)}
                  themeMode={themeMode}
                />
                <div ref={feedEndRef} />
              </>
            ) : resumeThreadId ? (
              isLoadingNativeHistory ? (
                <p className="py-10 text-center text-xs text-slate-500">
                  Đang nạp lại toàn bộ lịch sử hội thoại của phiên gốc…
                </p>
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
                    <p className="py-8 text-center text-xs text-slate-500">
                      Phiên gốc này chưa có tin nhắn văn bản — anh nhập yêu cầu bên dưới để nối tiếp nhé.
                    </p>
                  ) : (
                    <TaskEventFeed events={events} themeMode={themeMode} />
                  )}
                  <div ref={feedEndRef} />
                </>
              )
            ) : (
              <p className="py-10 text-center text-xs text-slate-500">
                {isNewSession
                  ? 'Phiên mới sẵn sàng — anh hãy chọn Model bên dưới và nhập yêu cầu!'
                  : 'Chưa có phiên nào. Anh có thể chọn Model bên dưới và gõ yêu cầu ngay!'}
              </p>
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
            isAntigravity={Boolean(isAntigravity)}
            selectedThreadId={resumeThreadId}
            themeMode={themeMode}
            onSelectSession={(sess) => {
              void selectNativeSession(sess);
            }}
          />
        )}
      </div>

      <div
        className={`border-t p-3.5 space-y-2.5 ${
          isLight ? 'border-slate-200 bg-slate-50' : 'border-slate-800 bg-slate-950/90'
        }`}
      >
        {resumeThreadId && (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-sky-700">
            <span className="truncate">
              Tiếp tục: {resumeSessionTitle ?? `${resumeThreadId.slice(0, 12)}…`}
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
              Hủy
            </button>
          </div>
        )}

        {!isTaskRunning && (
          <CodexComposer
            deskId={desk.definition.id}
            resumeThreadId={resumeThreadId}
            activeTaskIdForSteer={!isNewSession && canSteer && activeTask ? activeTask.id : null}
            compact
            onSubmitted={() => {
              setIsNewSession(false);
              setViewedTaskId(null);
              setResumeThreadId(null);
              setResumeSessionTitle(null);
              setResumeSourceBadge(null);
            }}
          />
        )}

        {!isTaskRunning && activeTask && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {activeTask.deskId !== 'codex-qa' && (
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void runAction(() => sendToCrossReview(activeTask.id))}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                  isLight
                    ? 'border-amber-400 bg-amber-50 text-amber-800 hover:bg-amber-100'
                    : 'border-amber-500/50 bg-amber-950/40 text-amber-200'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Gửi Codex QA Soi Khớp Nối
              </button>
            )}

            {hasActiveWorktree && (
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void runAction(() => discardWorktree(activeTask.id))}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hủy nhánh
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void runAction(() => mergeWorktree(activeTask.id))}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-emerald-500 cursor-pointer"
                >
                  <GitMerge className="h-3.5 w-3.5" />
                  Merge nhánh chính
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
