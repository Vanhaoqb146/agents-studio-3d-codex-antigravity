import { useState } from 'react';
import {
  Activity,
  BookOpen,
  Box,
  Columns2,
  Cpu,
  ExternalLink,
  FolderGit2,
  FolderOpen,
  GitBranch,
  ListTree,
  Maximize2,
  Moon,
  Plus,
  RefreshCw,
  Sun,
} from 'lucide-react';
import { useStudioStore } from '../state/studioStore.ts';
import { StudioLogo } from './StudioLogo.tsx';

export function TopCommandBar() {
  const connected = useStudioStore((s) => s.connected);
  const themeMode = useStudioStore((s) => s.themeMode);
  const viewMode = useStudioStore((s) => s.viewMode);
  const activeWorkspace = useStudioStore((s) => s.activeWorkspace);
  const workspaces = useStudioStore((s) => s.workspaces);
  const runtimeHealth = useStudioStore((s) => s.runtimeHealth);
  const modelCatalog = useStudioStore((s) => s.modelCatalog);
  const pickingNativeFolder = useStudioStore((s) => s.pickingNativeFolder);
  const gpuSaverMode = useStudioStore((s) => s.gpuSaverMode);

  const selectWorkspace = useStudioStore((s) => s.selectWorkspace);
  const pickNativeFolder = useStudioStore((s) => s.pickNativeFolder);
  const openWorkspacePicker = useStudioStore((s) => s.openWorkspacePicker);
  const openExternal = useStudioStore((s) => s.openExternal);
  const refreshHealth = useStudioStore((s) => s.refreshHealth);
  const openAssignModal = useStudioStore((s) => s.openAssignModal);
  const toggleContextDrawer = useStudioStore((s) => s.toggleContextDrawer);
  const setViewMode = useStudioStore((s) => s.setViewMode);
  const resetCamera = useStudioStore((s) => s.resetCamera);
  const toggleGpuSaver = useStudioStore((s) => s.toggleGpuSaver);
  const toggleThemeMode = useStudioStore((s) => s.toggleThemeMode);

  const [showHealthPopover, setShowHealthPopover] = useState(false);

  const isLight = themeMode === 'daylight';
  const codexReady = Boolean(runtimeHealth?.codex.available);
  const agyReady = Boolean(runtimeHealth?.antigravityCli.available);

  const barSurface = isLight
    ? 'border-slate-200/90 bg-white/95 text-slate-900'
    : 'border-slate-800 bg-slate-900/95 text-slate-100';

  const subtleBtn = isLight
    ? 'border-slate-300 bg-slate-100/90 text-slate-700 hover:bg-slate-200/80 hover:border-slate-400'
    : 'border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-700';

  return (
    <header
      className={`relative z-30 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2 backdrop-blur-xl ${barSurface}`}
    >
      {/* Left: Brand & Native Windows Project Picker */}
      <div className="flex flex-wrap items-center gap-2">
        <div
          className={`flex items-center gap-2 pr-2.5 border-r ${
            isLight ? 'border-slate-200' : 'border-slate-800'
          }`}
        >
          <StudioLogo size={34} />
          <div>
            <div className="flex items-center gap-1.5 text-xs font-extrabold tracking-wide">
              AGENT STUDIO
              <span
                className={`h-2 w-2 rounded-full ${
                  connected ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'
                }`}
              />
            </div>
            <div className={`text-[10px] font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
              Antigravity × Codex MCP
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <FolderGit2 className="h-4 w-4 text-sky-600 shrink-0" />
          <select
            aria-label="Chọn dự án đang làm việc"
            value={activeWorkspace?.id ?? ''}
            onChange={(e) => {
              if (e.target.value) {
                void selectWorkspace(e.target.value);
              }
            }}
            className={`max-w-[190px] rounded-xl border px-2 py-1.5 text-xs font-semibold focus:border-sky-500 focus:outline-none ${
              isLight
                ? 'border-slate-300 bg-slate-50 text-slate-900'
                : 'border-slate-700 bg-slate-950 text-slate-100'
            }`}
          >
            {workspaces.length === 0 && <option value="">Chưa chọn dự án</option>}
            {workspaces.map((ws) => (
              <option key={ws.id} value={ws.id}>
                {ws.name}
              </option>
            ))}
          </select>

          {activeWorkspace && (
            <span
              className={`hidden md:inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                isLight
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-slate-700 bg-slate-800 text-emerald-300'
              }`}
            >
              <GitBranch className="h-3 w-3" />
              {activeWorkspace.currentBranch}
            </span>
          )}

          {/* Primary Native Windows Open Folder Button */}
          <button
            type="button"
            disabled={pickingNativeFolder}
            onClick={() => void pickNativeFolder()}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold disabled:opacity-60 cursor-pointer ${subtleBtn}`}
            title="Mở hộp thoại chọn thư mục chuẩn Windows Explorer"
          >
            <FolderOpen className="h-3.5 w-3.5 text-sky-600" />
            <span>{pickingNativeFolder ? 'Đang mở Windows…' : 'Mở dự án'}</span>
          </button>

          <button
            type="button"
            onClick={openWorkspacePicker}
            className={`rounded-xl border p-1.5 cursor-pointer ${subtleBtn}`}
            title="Duyệt danh sách thư mục / dán đường dẫn thủ công"
          >
            <ListTree className="h-3.5 w-3.5" />
          </button>

          {activeWorkspace && (
            <button
              type="button"
              onClick={() => void openExternal('vscode')}
              className={`hidden xl:inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-semibold cursor-pointer ${subtleBtn}`}
              title="Mở thư mục dự án này trong VS Code"
            >
              <ExternalLink className="h-3 w-3" />
              VS Code
            </button>
          )}
        </div>
      </div>

      {/* Right: Mode Switcher + Shared Context + Health + Dispatch */}
      <div className="relative flex flex-wrap items-center gap-1.5">
        {/* View Mode Switch: 3D vs Split Cockpit */}
        <div
          className={`flex rounded-xl border p-0.5 ${
            isLight ? 'border-slate-300 bg-slate-100' : 'border-slate-700 bg-slate-950'
          }`}
        >
          <button
            type="button"
            onClick={() => setViewMode('3d')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer ${
              viewMode === '3d'
                ? 'bg-sky-600 text-white shadow-xs'
                : isLight
                  ? 'text-slate-600 hover:text-slate-900'
                  : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            3D
          </button>
          <button
            type="button"
            onClick={() => setViewMode('split')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer ${
              viewMode === 'split'
                ? 'bg-sky-600 text-white shadow-xs'
                : isLight
                  ? 'text-slate-600 hover:text-slate-900'
                  : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
            Song Song
          </button>
        </div>

        <button
          type="button"
          onClick={() => toggleContextDrawer(true)}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${subtleBtn}`}
          title="Xem và sửa Bộ nhớ Ngữ cảnh Chung (Bản đồ dự án, API contracts, File khóa)"
        >
          <BookOpen className="h-3.5 w-3.5 text-sky-600" />
          <span className="hidden lg:inline">Ngữ cảnh Chung</span>
        </button>

        <button
          type="button"
          onClick={() => setShowHealthPopover((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${subtleBtn}`}
          title="Trạng thái Antigravity CLI & Codex CLI"
        >
          <Activity className="h-3.5 w-3.5 text-sky-600" />
          <span className={`h-2 w-2 rounded-full ${agyReady ? 'bg-sky-500' : 'bg-amber-500'}`} />
          <span className={`h-2 w-2 rounded-full ${codexReady ? 'bg-emerald-500' : 'bg-rose-500'}`} />
          <span className="hidden xl:inline">
            {(modelCatalog?.agyModels.length ?? 0) + (modelCatalog?.codexModels.length ?? 0)} Models
          </span>
        </button>

        <button
          type="button"
          onClick={toggleThemeMode}
          className={`rounded-xl border p-1.5 cursor-pointer ${subtleBtn}`}
          title="Đổi giao diện Sáng / Tối"
        >
          {isLight ? <Sun className="h-3.5 w-3.5 text-amber-500" /> : <Moon className="h-3.5 w-3.5 text-sky-400" />}
        </button>

        {viewMode === '3d' && (
          <>
            <button
              type="button"
              onClick={resetCamera}
              className={`rounded-xl border p-1.5 cursor-pointer ${subtleBtn}`}
              title="Đưa góc nhìn về toàn cảnh 3D"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={toggleGpuSaver}
              className={`rounded-xl border p-1.5 cursor-pointer ${
                gpuSaverMode ? 'border-amber-400 bg-amber-50 text-amber-700' : subtleBtn
              }`}
              title="Bật/tắt chế độ 2D tiết kiệm GPU"
            >
              <Cpu className="h-3.5 w-3.5" />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => openAssignModal('agy-lead')}
          className="inline-flex items-center gap-1 rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-bold text-white shadow hover:bg-sky-500 active:scale-95 cursor-pointer"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" />
          Giao việc
        </button>

        {showHealthPopover && runtimeHealth && (
          <div
            className={`absolute right-0 top-14 z-40 w-80 rounded-2xl border p-4 text-xs shadow-2xl backdrop-blur-xl ${
              isLight
                ? 'border-slate-200 bg-white text-slate-900'
                : 'border-slate-700 bg-slate-900/95 text-slate-100'
            }`}
          >
            <div className="flex items-center justify-between border-b border-slate-200/60 pb-2">
              <span className="font-bold">Động cơ Hợp Nhất (Antigravity × Codex)</span>
              <button
                type="button"
                onClick={() => void refreshHealth()}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold cursor-pointer ${subtleBtn}`}
                title="Làm mới danh sách Model & kiểm tra lại phiên sau khi đổi tài khoản"
              >
                <RefreshCw className="h-3 w-3" />
                Làm mới
              </button>
            </div>
            <div className="mt-3 space-y-2">
              <div className="rounded-xl border border-slate-200/70 p-2.5">
                <div className="flex justify-between font-bold">
                  <span className="text-sky-600">Antigravity CLI (agy)</span>
                  <span className={agyReady ? 'text-emerald-600' : 'text-amber-600'}>
                    {runtimeHealth.antigravityCli.version ?? 'Chưa cài'}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Đồng bộ tài khoản qua Windows Credential Manager · {modelCatalog?.agyModels.length ?? 0} model khả dụng
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/70 p-2.5">
                <div className="flex justify-between font-bold">
                  <span className="text-emerald-600">Codex CLI</span>
                  <span>{runtimeHealth.codex.version ?? 'Chưa thấy'}</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Mặc định: {modelCatalog?.defaultCodexModel ?? '—'} ({modelCatalog?.defaultCodexEffort ?? 'high'}) ·{' '}
                  {modelCatalog?.codexModels.length ?? 0} model khả dụng
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
