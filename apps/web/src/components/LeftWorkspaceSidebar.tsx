import { useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FolderGit2,
  FolderPlus,
  Layers,
  ListTree,
  MessageSquarePlus,
  PanelLeftClose,
  Plus,
} from 'lucide-react';
import type { DeskId, TaskStatus } from '@agent-studio/shared';
import { useStudioStore } from '../state/studioStore.ts';
import { VISUAL_STATE_THEMES } from '../theme/visualTokens.ts';

function statusDotClass(status: TaskStatus): string {
  switch (status) {
    case 'running':
      return 'bg-sky-500 animate-pulse';
    case 'completed':
    case 'merged':
      return 'bg-emerald-500';
    case 'interrupted':
      return 'bg-amber-500';
    case 'failed':
      return 'bg-rose-500';
    default:
      return 'bg-slate-400';
  }
}

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function LeftWorkspaceSidebar() {
  const isOpen = useStudioStore((s) => s.isLeftSidebarOpen);
  const themeMode = useStudioStore((s) => s.themeMode);
  const workspaces = useStudioStore((s) => s.workspaces);
  const activeWorkspace = useStudioStore((s) => s.activeWorkspace);
  const runningDesksByWorkspace = useStudioStore((s) => s.runningDesksByWorkspace);
  const desks = useStudioStore((s) => s.desks);
  const tasks = useStudioStore((s) => s.tasks);
  const selectedDeskId = useStudioStore((s) => s.selectedDeskId);
  const requestedTaskSelection = useStudioStore((s) => s.requestedTaskSelection);
  const sharedContext = useStudioStore((s) => s.sharedContext);

  const toggleLeftSidebar = useStudioStore((s) => s.toggleLeftSidebar);
  const selectWorkspace = useStudioStore((s) => s.selectWorkspace);
  const pickNativeFolder = useStudioStore((s) => s.pickNativeFolder);
  const openWorkspacePicker = useStudioStore((s) => s.openWorkspacePicker);
  const openExternal = useStudioStore((s) => s.openExternal);
  const openDeskTaskSession = useStudioStore((s) => s.openDeskTaskSession);
  const toggleContextDrawer = useStudioStore((s) => s.toggleContextDrawer);
  const openAssignModal = useStudioStore((s) => s.openAssignModal);

  const [collapsedDeskGroups, setCollapsedDeskGroups] = useState<Partial<Record<DeskId, boolean>>>({});
  const [expandedDeskHistory, setExpandedDeskHistory] = useState<Partial<Record<DeskId, boolean>>>({});

  if (!isOpen) {
    return null;
  }

  const isLight = themeMode === 'daylight';
  const totalLockedCount = sharedContext
    ? Object.values(sharedContext.lockedZones).reduce((sum, list) => sum + list.length, 0)
    : 0;

  const toggleGroup = (deskId: DeskId) => {
    setCollapsedDeskGroups((prev) => ({ ...prev, [deskId]: !prev[deskId] }));
  };

  return (
    <aside
      aria-label="Sidebar dự án và phiên làm việc"
      className={`z-20 flex h-full w-64 shrink-0 flex-col border-r select-none ${
        isLight
          ? 'border-slate-200 bg-slate-50/95 text-slate-900'
          : 'border-slate-800 bg-slate-950/95 text-slate-100'
      }`}
    >
      {/* Top Sidebar Bar */}
      <div
        className={`flex items-center justify-between border-b px-3 py-2 ${
          isLight ? 'border-slate-200/80' : 'border-slate-800/80'
        }`}
      >
        <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
          <Layers className="h-3.5 w-3.5 text-sky-600" />
          Không gian Studio
        </div>
        <button
          type="button"
          onClick={() => toggleLeftSidebar(false)}
          title="Thu gọn Sidebar (Ctrl+B)"
          className={`rounded-lg p-1 cursor-pointer ${
            isLight
              ? 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-900'
              : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
          }`}
        >
          <PanelLeftClose className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Section 1: Workspaces / Projects */}
      <div
        className={`flex flex-col border-b ${
          isLight ? 'border-slate-200/80' : 'border-slate-800/80'
        }`}
      >
        <div className="flex items-center justify-between px-3 pt-2.5 pb-1.5">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
            Dự án ({workspaces.length})
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void pickNativeFolder()}
              title="Mở thêm thư mục dự án"
              className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-bold cursor-pointer ${
                isLight
                  ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <FolderPlus className="h-3 w-3 text-sky-600" />
              Mở
            </button>
            <button
              type="button"
              onClick={openWorkspacePicker}
              title="Duyệt / dán đường dẫn dự án"
              className={`rounded-md border p-1 cursor-pointer ${
                isLight
                  ? 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <ListTree className="h-3 w-3" />
            </button>
          </div>
        </div>

        <div className="max-h-48 overflow-y-auto px-2 pb-2 space-y-0.5">
          {workspaces.length === 0 ? (
            <div className="px-2 py-3 text-[11px] text-slate-500">Chưa có dự án nào được mở.</div>
          ) : (
            workspaces.map((ws) => {
              const isActive = ws.id === activeWorkspace?.id;
              const runningCount = (runningDesksByWorkspace[ws.id] ?? []).length;

              return (
                <div
                  key={ws.id}
                  className={`group relative flex items-center gap-2 rounded-xl px-2 py-1.5 transition ${
                    isActive
                      ? isLight
                        ? 'bg-sky-50 text-sky-900 ring-1 ring-sky-300'
                        : 'bg-sky-950/60 text-sky-100 ring-1 ring-sky-700/60'
                      : isLight
                        ? 'text-slate-700 hover:bg-slate-200/60'
                        : 'text-slate-300 hover:bg-slate-900'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void selectWorkspace(ws.id)}
                    title={`${ws.path} (${ws.currentBranch})`}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                  >
                    <FolderGit2
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isActive ? 'text-sky-600' : 'text-slate-400'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[11px] font-bold">{ws.name}</span>
                        {runningCount > 0 && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 py-0.2 text-[9px] font-extrabold text-emerald-600">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            {runningCount}
                          </span>
                        )}
                      </div>
                      <div className="truncate font-mono text-[9px] text-slate-500">
                        {ws.currentBranch}
                      </div>
                    </div>
                  </button>

                  <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void openExternal('vscode', ws.path);
                      }}
                      title="Mở dự án trong VS Code"
                      className={`rounded p-1 cursor-pointer ${
                        isLight ? 'hover:bg-sky-100 text-slate-600' : 'hover:bg-slate-800 text-slate-300'
                      }`}
                    >
                      <ExternalLink className="h-2.5 w-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        window.open(`/?workspace=${encodeURIComponent(ws.id)}`, '_blank', 'noopener');
                      }}
                      title="Mở dự án này ở tab trình duyệt độc lập"
                      className={`rounded p-1 text-[9px] font-bold cursor-pointer ${
                        isLight ? 'hover:bg-sky-100 text-sky-700' : 'hover:bg-slate-800 text-sky-300'
                      }`}
                    >
                      Tab
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Section 2: Threads & Tasks grouped by Desk for the active workspace */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between px-3 pt-2.5 pb-1">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
            Phiên theo Bàn ({tasks.length})
          </span>
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-2">
          {desks.map((desk, idx) => {
            const deskId = desk.definition.id;
            const deskTasks = tasks.filter((t) => t.deskId === deskId);
            const isGroupCollapsed = Boolean(collapsedDeskGroups[deskId]);
            const showAll = Boolean(expandedDeskHistory[deskId]);
            const visibleTasks = showAll ? deskTasks : deskTasks.slice(0, 5);
            const visualTheme = VISUAL_STATE_THEMES[desk.visualState];
            const isDeskSelected = selectedDeskId === deskId;

            const currentActiveTaskId =
              requestedTaskSelection && requestedTaskSelection.deskId === deskId
                ? requestedTaskSelection.taskId
                : (desk.activeTaskId ?? deskTasks[0]?.id ?? null);

            return (
              <div key={deskId} className="space-y-0.5">
                <div
                  className={`flex items-center justify-between gap-1 rounded-lg px-1.5 py-1 ${
                    isDeskSelected
                      ? isLight
                        ? 'bg-slate-200/75'
                        : 'bg-slate-900'
                      : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleGroup(deskId)}
                    className="flex min-w-0 flex-1 items-center gap-1 text-left cursor-pointer"
                  >
                    {isGroupCollapsed ? (
                      <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />
                    ) : (
                      <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" />
                    )}
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: desk.definition.accentHex }}
                    />
                    <span className="truncate text-[11px] font-extrabold">
                      #{idx + 1} {desk.definition.badgeLabel}
                    </span>
                    {visualTheme.isBusy && (
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${visualTheme.dotClass}`} />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => openDeskTaskSession(deskId, null)}
                    title={`Tạo phiên chat mới trên ${desk.definition.title}`}
                    className={`rounded p-0.5 cursor-pointer ${
                      isLight
                        ? 'text-slate-500 hover:bg-sky-100 hover:text-sky-700'
                        : 'text-slate-400 hover:bg-slate-800 hover:text-sky-300'
                    }`}
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" />
                  </button>
                </div>

                {!isGroupCollapsed && (
                  <div className="space-y-0.5 pl-3">
                    {deskTasks.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => openDeskTaskSession(deskId, null)}
                        className={`w-full rounded-lg px-2 py-1 text-left text-[10px] italic cursor-pointer ${
                          isLight
                            ? 'text-slate-400 hover:bg-slate-200/50 hover:text-slate-700'
                            : 'text-slate-500 hover:bg-slate-900 hover:text-slate-300'
                        }`}
                      >
                        + Bắt đầu phiên mới…
                      </button>
                    ) : (
                      <>
                        {visibleTasks.map((task) => {
                          const isCurrent = isDeskSelected && currentActiveTaskId === task.id;
                          return (
                            <button
                              key={task.id}
                              type="button"
                              onClick={() => openDeskTaskSession(deskId, task.id)}
                              title={task.title}
                              className={`flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left transition cursor-pointer ${
                                isCurrent
                                  ? isLight
                                    ? 'bg-white text-sky-900 shadow-xs ring-1 ring-sky-300'
                                    : 'bg-slate-900 text-sky-200 ring-1 ring-sky-600/60'
                                  : isLight
                                    ? 'text-slate-700 hover:bg-slate-200/60'
                                    : 'text-slate-300 hover:bg-slate-900/80'
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusDotClass(task.status)}`}
                              />
                              <span className="min-w-0 flex-1 truncate text-[11px] font-medium">
                                {task.title}
                              </span>
                              <span className="shrink-0 text-[9px] text-slate-400">
                                {formatShortTime(task.updatedAt)}
                              </span>
                            </button>
                          );
                        })}

                        {deskTasks.length > 5 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedDeskHistory((prev) => ({
                                ...prev,
                                [deskId]: !showAll,
                              }))
                            }
                            className="px-2 py-0.5 text-[10px] font-semibold text-sky-600 hover:underline cursor-pointer"
                          >
                            {showAll ? 'Thu gọn' : `Xem thêm ${deskTasks.length - 5} phiên…`}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Quick Footer */}
      <div
        className={`flex items-center gap-1.5 border-t p-2 ${
          isLight ? 'border-slate-200 bg-white/70' : 'border-slate-800 bg-slate-950'
        }`}
      >
        <button
          type="button"
          onClick={() => toggleContextDrawer(true)}
          className={`flex flex-1 items-center justify-center gap-1 rounded-lg border py-1.5 text-[10px] font-bold cursor-pointer ${
            isLight
              ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
          }`}
          title="Mở Bộ nhớ Ngữ cảnh Chung (3 tầng)"
        >
          <BookOpen className="h-3.5 w-3.5 text-sky-600" />
          Ngữ cảnh
          {totalLockedCount > 0 && (
            <span className="rounded-full bg-amber-500/20 px-1.5 text-[9px] font-extrabold text-amber-600">
              {totalLockedCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => openAssignModal('agy-lead')}
          className="inline-flex items-center justify-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1.5 text-[10px] font-bold text-white shadow hover:bg-sky-500 cursor-pointer"
          title="Giao nhiệm vụ mới (Alt+N)"
        >
          <Plus className="h-3.5 w-3.5" />
          Giao
        </button>
      </div>
    </aside>
  );
}
