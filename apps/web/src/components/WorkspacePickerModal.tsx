import { useEffect, useState } from 'react';
import {
  ArrowUp,
  Check,
  Folder,
  FolderGit2,
  HardDrive,
  X,
} from 'lucide-react';
import type { DirectoryBrowseResult } from '@agent-studio/shared';
import { studioApi } from '../state/apiClient.ts';
import { useStudioStore } from '../state/studioStore.ts';

function stripWrappingQuotes(value: string): string {
  return value.trim().replace(/^["'“”]+|["'“”]+$/g, '').trim();
}

export function WorkspacePickerModal() {
  const isOpen = useStudioStore((s) => s.isWorkspacePickerOpen);
  const themeMode = useStudioStore((s) => s.themeMode);
  const closeWorkspacePicker = useStudioStore((s) => s.closeWorkspacePicker);
  const registerWorkspace = useStudioStore((s) => s.registerWorkspace);
  const setBanner = useStudioStore((s) => s.setBanner);

  const [browseData, setBrowseData] = useState<DirectoryBrowseResult | null>(null);
  const [manualPath, setManualPath] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isLight = themeMode === 'daylight';

  const loadFolder = async (targetPath?: string) => {
    setLoading(true);
    try {
      const result = await studioApi.browseDirectories(targetPath);
      setBrowseData(result);
      setManualPath(result.currentPath);
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Không thể đọc danh sách thư mục',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void loadFolder();
    }
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  const handleChoosePath = async (rawPath: string) => {
    const cleaned = stripWrappingQuotes(rawPath);
    if (!cleaned) {
      return;
    }
    setSubmitting(true);
    try {
      await registerWorkspace(cleaned);
      closeWorkspacePicker();
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Không thể mở thư mục dự án',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
      <div
        className={`flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border shadow-2xl ${
          isLight
            ? 'border-slate-200 bg-white text-slate-900'
            : 'border-slate-700 bg-slate-900 text-slate-100'
        }`}
      >
        <div
          className={`flex items-center justify-between border-b px-5 py-3.5 ${
            isLight ? 'border-slate-200 bg-slate-50' : 'border-slate-800 bg-slate-950/50'
          }`}
        >
          <div>
            <h2 className="text-base font-bold">Mở thư mục Dự án trên máy</h2>
            <p className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
              Click chọn trực tiếp bên dưới hoặc dán đường dẫn từ Windows Explorer (hỗ trợ cả dấu ngoặc kép)
            </p>
          </div>
          <button
            type="button"
            onClick={closeWorkspacePicker}
            className={`rounded-lg p-1.5 cursor-pointer ${
              isLight ? 'text-slate-500 hover:bg-slate-200' : 'text-slate-400 hover:bg-slate-800'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Manual Path Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleChoosePath(manualPath);
          }}
          className={`flex items-center gap-2 border-b px-5 py-3 ${
            isLight ? 'border-slate-200' : 'border-slate-800'
          }`}
        >
          <input
            type="text"
            value={manualPath}
            onChange={(e) => setManualPath(e.target.value)}
            placeholder='VD: D:\Projects\my-app'
            className={`flex-1 rounded-xl border px-3 py-2 text-xs font-medium focus:border-sky-500 focus:outline-none ${
              isLight
                ? 'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400'
                : 'border-slate-700 bg-slate-950 text-slate-100 placeholder:text-slate-500'
            }`}
          />
          <button
            type="button"
            disabled={loading || !manualPath.trim()}
            onClick={() => void loadFolder(stripWrappingQuotes(manualPath))}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer ${
              isLight
                ? 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
                : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            Duyệt tới
          </button>
          <button
            type="submit"
            disabled={submitting || !manualPath.trim()}
            className="inline-flex items-center gap-1 rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white shadow hover:bg-sky-500 disabled:opacity-50 cursor-pointer"
          >
            <Check className="h-3.5 w-3.5" />
            Mở thư mục này
          </button>
        </form>

        {/* Drive Roots & Parent Navigation */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 border-b px-5 py-2 text-xs ${
            isLight ? 'border-slate-200 bg-slate-50/80' : 'border-slate-800 bg-slate-950/40'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <HardDrive className="h-3.5 w-3.5 text-sky-600" />
            {(browseData?.roots ?? []).map((root) => (
              <button
                key={root}
                type="button"
                onClick={() => void loadFolder(root)}
                className={`rounded-md border px-2 py-0.5 font-semibold cursor-pointer ${
                  isLight
                    ? 'border-slate-300 bg-white text-slate-700 hover:border-sky-500'
                    : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-sky-400'
                }`}
              >
                {root}
              </button>
            ))}
          </div>

          {browseData?.parentPath && (
            <button
              type="button"
              onClick={() => void loadFolder(browseData.parentPath!)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-semibold cursor-pointer ${
                isLight
                  ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <ArrowUp className="h-3.5 w-3.5" />
              Lên thư mục cha
            </button>
          )}
        </div>

        {/* Subdirectory List */}
        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="py-10 text-center text-xs text-slate-500">Đang đọc danh sách thư mục…</div>
          ) : (browseData?.directories.length ?? 0) === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Không có thư mục con bên trong. Anh có thể bấm "Mở thư mục này" ở góc trên.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {browseData?.directories.map((dir) => (
                <div
                  key={dir.path}
                  className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 transition ${
                    isLight
                      ? 'border-slate-200 bg-slate-50/70 hover:border-sky-400 hover:bg-sky-50/40'
                      : 'border-slate-800 bg-slate-950/60 hover:border-slate-600'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void loadFolder(dir.path)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                    title="Click để đi vào thư mục con"
                  >
                    {dir.isGitRepo ? (
                      <FolderGit2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <Folder className="h-4 w-4 shrink-0 text-amber-500" />
                    )}
                    <span className="truncate text-xs font-semibold">{dir.name}</span>
                    {dir.isGitRepo && (
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-600 shrink-0">
                        GIT
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleChoosePath(dir.path)}
                    className="rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-sky-500 shrink-0 cursor-pointer"
                  >
                    Chọn
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
