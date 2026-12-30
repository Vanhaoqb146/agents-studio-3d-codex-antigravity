import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Code2,
  ExternalLink,
  FileText,
  FolderOpen,
  ZoomIn,
  ZoomOut,
  X,
} from 'lucide-react';
import { studioApi, type LocalTextPreviewResult } from '../state/apiClient.ts';
import { useStudioStore } from '../state/studioStore.ts';
import { ChatMarkdown } from './ChatMarkdown.tsx';

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function RichPreviewModal() {
  const previewModal = useStudioStore((s) => s.previewModal);
  const closePreviewModal = useStudioStore((s) => s.closePreviewModal);
  const openLocalFile = useStudioStore((s) => s.openLocalFile);
  const themeMode = useStudioStore((s) => s.themeMode);

  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [docResult, setDocResult] = useState<LocalTextPreviewResult | null>(null);
  const [rawMode, setRawMode] = useState(false);

  const isLight = themeMode === 'daylight';

  useEffect(() => {
    setZoomPercent(100);
    setRawMode(false);
    setDocError(null);
    setDocResult(null);

    if (!previewModal || previewModal.kind !== 'document') {
      return;
    }

    let cancelled = false;
    setDocLoading(true);
    studioApi
      .readLocalTextFile(previewModal.filePath)
      .then((res) => {
        if (!cancelled) {
          setDocResult(res);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setDocError(err instanceof Error ? err.message : 'Không thể đọc nội dung file.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setDocLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [previewModal]);

  if (!previewModal) {
    return null;
  }

  if (previewModal.kind === 'image') {
    const fileName = previewModal.filePath.split(/[\\/]/).pop() || previewModal.filePath;
    return (
      <div
        className="fixed inset-0 z-50 flex flex-col bg-slate-950/85 backdrop-blur-sm"
        onClick={closePreviewModal}
      >
        <div
          className="flex items-center justify-between border-b border-slate-800 bg-slate-950/90 px-4 py-3 text-slate-100"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="min-w-0">
            <div className="truncate text-xs font-bold">
              {previewModal.caption && previewModal.caption !== fileName
                ? `${previewModal.caption} (${fileName})`
                : fileName}
            </div>
            <div className="truncate font-mono text-[10px] text-slate-400">
              {previewModal.filePath}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setZoomPercent((z) => Math.max(50, z - 25))}
              className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 hover:bg-slate-800 cursor-pointer"
              title="Thu nhỏ"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoomPercent(100)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] font-semibold hover:bg-slate-800 cursor-pointer"
              title="Đặt lại 100%"
            >
              {zoomPercent}%
            </button>
            <button
              type="button"
              onClick={() => setZoomPercent((z) => Math.min(250, z + 25))}
              className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 hover:bg-slate-800 cursor-pointer"
              title="Phóng to"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void openLocalFile(previewModal.filePath, 'open')}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-sky-500 cursor-pointer"
            >
              <ExternalLink className="h-3 w-3" />
              Mở ngoài
            </button>
            <button
              type="button"
              onClick={() => void openLocalFile(previewModal.filePath, 'reveal')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-800 cursor-pointer"
            >
              <FolderOpen className="h-3 w-3" />
              Thư mục
            </button>
            <button
              type="button"
              onClick={closePreviewModal}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              title="Đóng (Esc)"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center overflow-auto p-6">
          <img
            src={studioApi.buildMediaPreviewUrl(previewModal.filePath)}
            alt={previewModal.caption || fileName}
            onClick={(e) => e.stopPropagation()}
            style={{ width: zoomPercent === 100 ? undefined : `${zoomPercent}%` }}
            className={
              zoomPercent === 100
                ? 'max-h-full max-w-full rounded-xl object-contain shadow-2xl'
                : 'max-w-none rounded-xl shadow-2xl'
            }
          />
        </div>
      </div>
    );
  }

  const fallbackName = previewModal.filePath.split(/[\\/]/).pop() || previewModal.filePath;
  const resolvedPath = docResult?.filePath ?? previewModal.filePath;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-xs"
      onClick={closePreviewModal}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex h-full w-full max-w-3xl flex-col border-l shadow-2xl ${
          isLight
            ? 'border-slate-200 bg-white text-slate-900'
            : 'border-slate-700 bg-slate-900 text-slate-100'
        }`}
      >
        <div
          className={`flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5 ${
            isLight ? 'border-slate-200 bg-slate-50' : 'border-slate-800 bg-slate-950/60'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <FileText className="h-5 w-5 shrink-0 text-sky-600" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-sm font-bold">
                  {docResult?.fileName ?? fallbackName}
                </h2>
                {docResult && (
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                      isLight ? 'bg-slate-200 text-slate-700' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {formatBytes(docResult.sizeBytes)}
                  </span>
                )}
              </div>
              <p
                className={`truncate font-mono text-[10px] ${
                  isLight ? 'text-slate-500' : 'text-slate-400'
                }`}
                title={resolvedPath}
              >
                {resolvedPath}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {docResult?.isMarkdown && (
              <button
                type="button"
                onClick={() => setRawMode((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                  isLight
                    ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                {rawMode ? 'Xem định dạng' : 'Mã nguồn'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void openLocalFile(resolvedPath, 'vscode')}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-sky-500 cursor-pointer"
            >
              <ExternalLink className="h-3 w-3" />
              Mở VS Code
            </button>
            <button
              type="button"
              onClick={() => void openLocalFile(resolvedPath, 'reveal')}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                isLight
                  ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <FolderOpen className="h-3 w-3" />
              Thư mục
            </button>
            <button
              type="button"
              onClick={closePreviewModal}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 cursor-pointer"
              title="Đóng (Esc)"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {docLoading && (
            <div className="py-12 text-center text-xs text-slate-500">Đang đọc nội dung file…</div>
          )}

          {docError && (
            <div
              className={`rounded-xl border p-4 text-xs ${
                isLight
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : 'border-rose-800/60 bg-rose-950/40 text-rose-200'
              }`}
            >
              <div className="font-bold">Không thể xem trực tiếp file này</div>
              <p className="mt-1">{docError}</p>
              <button
                type="button"
                onClick={() => void openLocalFile(resolvedPath, 'vscode')}
                className="mt-3 inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-sky-500 cursor-pointer"
              >
                Mở bằng VS Code
              </button>
            </div>
          )}

          {docResult && (
            <>
              {docResult.truncated && (
                <div
                  className={`mb-3 flex items-center gap-2 rounded-lg border px-3 py-2 text-[11px] ${
                    isLight
                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                      : 'border-amber-500/40 bg-amber-950/40 text-amber-200'
                  }`}
                >
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span>
                    File vượt quá 512 KB nên chỉ hiển thị phần đầu. Hãy bấm{' '}
                    <strong>Mở VS Code</strong> để xem toàn bộ.
                  </span>
                </div>
              )}

              {docResult.isMarkdown && !rawMode ? (
                <ChatMarkdown content={docResult.content} themeMode={themeMode} />
              ) : (
                <pre
                  className={`overflow-x-auto rounded-xl border p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap ${
                    isLight
                      ? 'border-slate-200 bg-slate-50 text-slate-800'
                      : 'border-slate-800 bg-slate-950 text-slate-200'
                  }`}
                >
                  <code>{docResult.content}</code>
                </pre>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
