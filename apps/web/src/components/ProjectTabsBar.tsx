import { ExternalLink, FolderPlus, Layers } from 'lucide-react';
import { useStudioStore } from '../state/studioStore.ts';

export function ProjectTabsBar() {
  const isLeftSidebarOpen = useStudioStore((s) => s.isLeftSidebarOpen);
  const themeMode = useStudioStore((s) => s.themeMode);
  const workspaces = useStudioStore((s) => s.workspaces);
  const activeWorkspace = useStudioStore((s) => s.activeWorkspace);
  const runningDesksByWorkspace = useStudioStore((s) => s.runningDesksByWorkspace);
  const selectWorkspace = useStudioStore((s) => s.selectWorkspace);
  const pickNativeFolder = useStudioStore((s) => s.pickNativeFolder);
  const openWorkspacePicker = useStudioStore((s) => s.openWorkspacePicker);

  // When Left Sidebar is open, projects live vertically in the sidebar to save top height.
  if (isLeftSidebarOpen || workspaces.length === 0) {
    return null;
  }

  const isLight = themeMode === 'daylight';
  const totalRunningProjects = Object.values(runningDesksByWorkspace).filter(
    (desks) => desks.length > 0,
  ).length;

  return (
    <div
      className={`relative z-20 flex shrink-0 items-center justify-between gap-2 border-b px-3 py-1 ${
        isLight
          ? 'border-slate-200/80 bg-slate-50/90 text-slate-700'
          : 'border-slate-800/90 bg-slate-950/90 text-slate-300'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto no-scrollbar">
        <span
          className={`inline-flex shrink-0 items-center gap-1 pr-1 text-[10px] font-bold uppercase tracking-wider ${
            isLight ? 'text-slate-500' : 'text-slate-400'
          }`}
          title="Mỗi tab dự án sở hữu một văn phòng 3 bàn độc lập, có thể chạy song song cùng lúc"
        >
          <Layers className="h-3 w-3 text-sky-600" />
          Dự án ({workspaces.length})
          {totalRunningProjects > 0 && (
            <span className="ml-0.5 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-600">
              {totalRunningProjects} chạy ngầm
            </span>
          )}
        </span>

        {workspaces.map((ws) => {
          const isActive = ws.id === activeWorkspace?.id;
          const runningDesks = runningDesksByWorkspace[ws.id] ?? [];
          const isRunning = runningDesks.length > 0;
          return (
            <div
              key={ws.id}
              className={`group flex shrink-0 items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition ${
                isActive
                  ? isLight
                    ? 'border-sky-400 bg-white text-sky-800 shadow-xs'
                    : 'border-sky-500/80 bg-slate-900 text-sky-300'
                  : isLight
                    ? 'border-slate-200 bg-slate-100/70 text-slate-600 hover:bg-white'
                    : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:bg-slate-800'
              }`}
            >
              <button
                type="button"
                onClick={() => void selectWorkspace(ws.id)}
                title={`${ws.path} (${ws.currentBranch})`}
                className="flex items-center gap-1.5 cursor-pointer"
              >
                {isRunning && (
                  <span
                    className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"
                    title={`${runningDesks.length} bàn đang chạy`}
                  />
                )}
                <span className="max-w-[140px] truncate">{ws.name}</span>
                {isRunning && (
                  <span className="rounded bg-emerald-500/15 px-1 text-[9px] font-extrabold text-emerald-600">
                    {runningDesks.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  window.open(`/?workspace=${encodeURIComponent(ws.id)}`, '_blank', 'noopener')
                }
                title="Mở dự án này ở một tab trình duyệt độc lập (chạy & xem song song nhiều cửa sổ)"
                className="rounded p-0.5 opacity-45 hover:bg-slate-200/70 hover:opacity-100 dark:hover:bg-slate-700 cursor-pointer"
              >
                <ExternalLink className="h-2.5 w-2.5" />
              </button>
            </div>
          );
        })}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => void pickNativeFolder()}
          onContextMenu={(e) => {
            e.preventDefault();
            openWorkspacePicker();
          }}
          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold cursor-pointer ${
            isLight
              ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
          title="Thêm thư mục dự án khác vào danh sách tab để chạy song song"
        >
          <FolderPlus className="h-3 w-3 text-sky-600" />
          + Dự án
        </button>
      </div>
    </div>
  );
}
