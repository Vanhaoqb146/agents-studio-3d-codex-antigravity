import { RefreshCw } from 'lucide-react';
import type { TaskRecord } from '@agent-studio/shared';
import type { StudioThemeMode } from '../theme/visualTokens.ts';

interface DiffViewerPanelProps {
  readonly task: TaskRecord;
  readonly themeMode: StudioThemeMode;
  readonly diffText: string | undefined;
  readonly loading: boolean;
  readonly onRefresh: () => void;
}

export function DiffViewerPanel({
  task,
  themeMode,
  diffText,
  loading,
  onRefresh,
}: DiffViewerPanelProps) {
  const isLight = themeMode === 'daylight';
  const { changedFiles, diffStat, taskBranch, workingDirectory } = task.gitSummary;
  const lines = (diffText ?? '').split(/\r?\n/);

  return (
    <div className="flex h-full flex-col gap-3">
      <div
        className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
          isLight ? 'border-slate-200 bg-slate-50' : 'border-slate-800 bg-slate-950/70'
        }`}
      >
        <div className="min-w-0">
          <div className="font-bold truncate">
            {taskBranch ? `Nhánh: ${taskBranch}` : 'Thư mục gốc (Direct)'}
          </div>
          <div
            className={`text-[11px] truncate ${isLight ? 'text-slate-600' : 'text-slate-400'}`}
            title={workingDirectory}
          >
            {diffStat}
          </div>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold disabled:opacity-50 cursor-pointer ${
            isLight
              ? 'border-slate-300 bg-white text-sky-700 hover:bg-slate-100'
              : 'border-slate-700 bg-slate-800 text-sky-300 hover:bg-slate-700'
          }`}
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          Làm mới Diff
        </button>
      </div>

      {changedFiles.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {changedFiles.map((file) => (
            <span
              key={file.path}
              className={`rounded-md border px-2 py-0.5 text-[10px] font-mono font-semibold ${
                isLight
                  ? 'border-slate-300 bg-slate-100 text-slate-800'
                  : 'border-slate-700 bg-slate-800 text-slate-200'
              }`}
            >
              {file.path}
            </span>
          ))}
        </div>
      )}

      <div
        className={`flex-1 overflow-auto rounded-xl border p-3 font-mono text-[11px] leading-relaxed ${
          isLight
            ? 'border-slate-200 bg-slate-50 text-slate-800'
            : 'border-slate-800 bg-slate-950 text-slate-200'
        }`}
      >
        {!diffText ? (
          <div className="py-8 text-center text-slate-500">
            {loading ? 'Đang trích xuất git diff…' : 'Chưa có thay đổi mã nguồn nào trong phiên này.'}
          </div>
        ) : (
          lines.map((line, idx) => {
            let lineClass = isLight ? 'text-slate-700' : 'text-slate-300';
            if (line.startsWith('+++') || line.startsWith('---')) {
              lineClass = isLight ? 'font-bold text-slate-900' : 'font-bold text-slate-100';
            } else if (line.startsWith('+')) {
              lineClass = isLight
                ? 'bg-emerald-100 text-emerald-900'
                : 'bg-emerald-950/45 text-emerald-300';
            } else if (line.startsWith('-')) {
              lineClass = isLight
                ? 'bg-rose-100 text-rose-900'
                : 'bg-rose-950/45 text-rose-300';
            } else if (line.startsWith('@@')) {
              lineClass = isLight ? 'font-semibold text-sky-700' : 'text-sky-400';
            }
            return (
              <div key={idx} className={`whitespace-pre-wrap break-all px-1 ${lineClass}`}>
                {line || ' '}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
