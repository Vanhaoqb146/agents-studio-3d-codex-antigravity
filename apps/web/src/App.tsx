import { useEffect } from 'react';
import { X } from 'lucide-react';
import { StudioCanvas } from './scene/StudioCanvas.tsx';
import { SplitCockpitView } from './components/SplitCockpitView.tsx';
import { TopCommandBar } from './components/TopCommandBar.tsx';
import { ProjectTabsBar } from './components/ProjectTabsBar.tsx';
import { BottomTaskDock } from './components/BottomTaskDock.tsx';
import { DeskControlDrawer } from './components/DeskControlDrawer.tsx';
import { TaskAssignModal } from './components/TaskAssignModal.tsx';
import { WorkspacePickerModal } from './components/WorkspacePickerModal.tsx';
import { SharedContextDrawer } from './components/SharedContextDrawer.tsx';
import { RichPreviewModal } from './components/RichPreviewModal.tsx';
import { LeftWorkspaceSidebar } from './components/LeftWorkspaceSidebar.tsx';
import { useStudioStore } from './state/studioStore.ts';

export function App() {
  const initializeRealtime = useStudioStore((s) => s.initializeRealtime);
  const themeMode = useStudioStore((s) => s.themeMode);
  const viewMode = useStudioStore((s) => s.viewMode);
  const chatFocusFull = useStudioStore((s) => s.chatFocusFull);
  const selectedDeskId = useStudioStore((s) => s.selectedDeskId);
  const desks = useStudioStore((s) => s.desks);
  const selectDesk = useStudioStore((s) => s.selectDesk);
  const closeAssignModal = useStudioStore((s) => s.closeAssignModal);
  const closeWorkspacePicker = useStudioStore((s) => s.closeWorkspacePicker);
  const toggleContextDrawer = useStudioStore((s) => s.toggleContextDrawer);
  const openAssignModal = useStudioStore((s) => s.openAssignModal);
  const isAssignModalOpen = useStudioStore((s) => s.isAssignModalOpen);
  const isWorkspacePickerOpen = useStudioStore((s) => s.isWorkspacePickerOpen);
  const isContextDrawerOpen = useStudioStore((s) => s.isContextDrawerOpen);
  const previewModal = useStudioStore((s) => s.previewModal);
  const closePreviewModal = useStudioStore((s) => s.closePreviewModal);
  const toggleLeftSidebar = useStudioStore((s) => s.toggleLeftSidebar);
  const bannerMessage = useStudioStore((s) => s.bannerMessage);
  const setBanner = useStudioStore((s) => s.setBanner);

  const isLight = themeMode === 'daylight';

  useEffect(() => {
    const cleanup = initializeRealtime();
    return cleanup;
  }, [initializeRealtime]);

  useEffect(() => {
    if (!bannerMessage) {
      return;
    }
    const timer = setTimeout(() => setBanner(null), 5500);
    return () => clearTimeout(timer);
  }, [bannerMessage, setBanner]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewModal) {
          closePreviewModal();
        } else if (isContextDrawerOpen) {
          toggleContextDrawer(false);
        } else if (isWorkspacePickerOpen) {
          closeWorkspacePicker();
        } else if (isAssignModalOpen) {
          closeAssignModal();
        } else {
          selectDesk(null);
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleLeftSidebar();
        return;
      }
      if (e.altKey && ['1', '2', '3'].includes(e.key)) {
        e.preventDefault();
        const target = desks[Number(e.key) - 1];
        if (target) {
          selectDesk(target.definition.id);
        }
      }
      if (e.altKey && (e.key === 'n' || e.key === 'N')) {
        e.preventDefault();
        openAssignModal('codex-logic');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    previewModal,
    closePreviewModal,
    isContextDrawerOpen,
    isWorkspacePickerOpen,
    isAssignModalOpen,
    toggleContextDrawer,
    toggleLeftSidebar,
    closeWorkspacePicker,
    closeAssignModal,
    selectDesk,
    openAssignModal,
    desks,
  ]);

  return (
    <main
      className={`flex h-screen w-screen flex-col overflow-hidden ${
        isLight ? 'bg-slate-100 text-slate-900' : 'bg-slate-950 text-slate-100'
      }`}
    >
      <TopCommandBar />
      <ProjectTabsBar />

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <LeftWorkspaceSidebar />
        <div className="relative flex min-w-0 flex-1 overflow-hidden">
          {viewMode === '3d' ? (
            <>
              {!(chatFocusFull && selectedDeskId !== null) && (
                <div className="relative h-full min-w-[250px] flex-1 overflow-hidden">
                  <StudioCanvas />
                  <BottomTaskDock />
                </div>
              )}
              <DeskControlDrawer />
            </>
          ) : (
            <SplitCockpitView />
          )}
        </div>
      </div>

      <TaskAssignModal />
      <WorkspacePickerModal />
      <SharedContextDrawer />
      <RichPreviewModal />

      {bannerMessage && (
        <div
          className={`fixed left-1/2 top-16 z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl border px-4 py-2.5 text-xs font-semibold shadow-2xl backdrop-blur-md ${
            bannerMessage.kind === 'error'
              ? 'border-rose-500 bg-rose-600 text-white'
              : bannerMessage.kind === 'success'
                ? 'border-emerald-500 bg-emerald-600 text-white'
                : isLight
                  ? 'border-sky-300 bg-white text-slate-900'
                  : 'border-sky-500/60 bg-slate-900/95 text-sky-100'
          }`}
        >
          <span>{bannerMessage.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="opacity-80 hover:opacity-100 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </main>
  );
}
