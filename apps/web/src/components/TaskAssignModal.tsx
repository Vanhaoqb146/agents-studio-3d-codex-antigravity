import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { DeskId } from '@agent-studio/shared';
import { useStudioStore } from '../state/studioStore.ts';
import { VISUAL_STATE_THEMES, getPillClass } from '../theme/visualTokens.ts';
import { CodexComposer } from './CodexComposer.tsx';

export function TaskAssignModal() {
  const isOpen = useStudioStore((s) => s.isAssignModalOpen);
  const themeMode = useStudioStore((s) => s.themeMode);
  const initialDeskId = useStudioStore((s) => s.assignModalDeskId);
  const desks = useStudioStore((s) => s.desks);
  const activeWorkspace = useStudioStore((s) => s.activeWorkspace);
  const closeAssignModal = useStudioStore((s) => s.closeAssignModal);

  const [deskId, setDeskId] = useState<DeskId>('agy-lead');
  const isLight = themeMode === 'daylight';

  useEffect(() => {
    if (isOpen) {
      setDeskId(initialDeskId ?? 'agy-lead');
    }
  }, [isOpen, initialDeskId]);

  if (!isOpen) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
      <div
        className={`flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border shadow-2xl ${
          isLight
            ? 'border-slate-200 bg-white text-slate-900'
            : 'border-slate-700 bg-slate-900 text-slate-100'
        }`}
      >
        <div
          className={`flex items-center justify-between border-b px-5 py-3.5 ${
            isLight ? 'border-slate-200 bg-slate-50' : 'border-slate-800'
          }`}
        >
          <div>
            <h2 className="text-base font-bold">Giao nhiệm vụ trong Văn Phòng Hợp Nhất</h2>
            <p className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
              Dự án:{' '}
              <span className="font-bold text-sky-600">{activeWorkspace?.name ?? 'Chưa chọn'}</span>{' '}
              ({activeWorkspace?.currentBranch ?? '—'}) · Tự động đính kèm Bộ nhớ Ngữ cảnh Chung
            </p>
          </div>
          <button
            type="button"
            onClick={closeAssignModal}
            className={`rounded-lg p-1.5 cursor-pointer ${
              isLight ? 'text-slate-500 hover:bg-slate-200' : 'text-slate-400 hover:bg-slate-800'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-4">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {desks.map((d) => {
              const active = d.definition.id === deskId;
              const theme = VISUAL_STATE_THEMES[d.visualState];
              return (
                <button
                  key={d.definition.id}
                  type="button"
                  onClick={() => setDeskId(d.definition.id)}
                  className={`flex flex-col rounded-xl border p-3 text-left transition cursor-pointer ${
                    isLight
                      ? active
                        ? 'border-sky-500 bg-sky-50/75 ring-2 ring-sky-500/20'
                        : 'border-slate-200 bg-slate-50/60 hover:border-slate-300'
                      : active
                        ? 'border-sky-400 bg-sky-950/35'
                        : 'border-slate-800 bg-slate-950/60'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span
                      className="rounded px-1.5 py-0.5 text-[10px] font-extrabold"
                      style={{
                        backgroundColor: `${d.definition.accentHex}1f`,
                        color: d.definition.accentHex,
                      }}
                    >
                      {d.definition.badgeLabel}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getPillClass(theme, themeMode)}`}
                    >
                      {theme.label}
                    </span>
                  </div>
                  <div className="mt-1.5 text-xs font-bold">{d.definition.title}</div>
                  <div className={`mt-0.5 text-[11px] line-clamp-2 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                    {d.definition.roleSubtitle}
                  </div>
                </button>
              );
            })}
          </div>

          <CodexComposer deskId={deskId} onSubmitted={closeAssignModal} />
        </div>
      </div>
    </div>
  );
}
