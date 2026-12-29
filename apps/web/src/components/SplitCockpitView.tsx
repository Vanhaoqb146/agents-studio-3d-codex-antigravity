import { useState } from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { useStudioStore } from '../state/studioStore.ts';
import { DeskWorkspaceColumn } from './DeskWorkspaceColumn.tsx';

export function SplitCockpitView() {
  const themeMode = useStudioStore((s) => s.themeMode);
  const desks = useStudioStore((s) => s.desks);
  const tasks = useStudioStore((s) => s.tasks);
  const sendToCrossReview = useStudioStore((s) => s.sendToCrossReview);

  const [rightDeskId, setRightDeskId] = useState<'codex-logic' | 'codex-qa'>('codex-logic');
  const isLight = themeMode === 'daylight';

  const agyDesk = desks.find((d) => d.definition.id === 'agy-lead');
  const agyTask = tasks.find((t) => t.id === agyDesk?.activeTaskId) ?? tasks.find((t) => t.deskId === 'agy-lead');
  const codexDesk = desks.find((d) => d.definition.id === 'codex-logic');
  const codexTask = tasks.find((t) => t.id === codexDesk?.activeTaskId) ?? tasks.find((t) => t.deskId === 'codex-logic');

  return (
    <div
      className={`grid h-full w-full grid-cols-1 gap-3.5 overflow-hidden p-3.5 lg:grid-cols-2 ${
        isLight ? 'bg-slate-100' : 'bg-slate-950'
      }`}
    >
      {/* Left: Interactive Antigravity Lead & UI Desk */}
      <DeskWorkspaceColumn
        deskId="agy-lead"
        headerExtra={
          agyTask && agyTask.status !== 'running' ? (
            <button
              type="button"
              onClick={() => {
                setRightDeskId('codex-qa');
                void sendToCrossReview(agyTask.id);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-amber-400 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100 cursor-pointer"
              title="Đẩy kết quả & git diff từ Antigravity sang Codex QA kiểm tra chéo"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              QA Chéo
              <ArrowRight className="h-3 w-3" />
            </button>
          ) : null
        }
      />

      {/* Right: Interactive Codex Logic / Codex QA Switchable Desk */}
      <DeskWorkspaceColumn
        deskId={rightDeskId}
        headerExtra={
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setRightDeskId('codex-logic')}
              className={`rounded-lg px-2 py-1 text-[11px] font-bold cursor-pointer ${
                rightDeskId === 'codex-logic'
                  ? 'bg-emerald-600 text-white'
                  : isLight
                    ? 'bg-white border border-slate-300 text-slate-700'
                    : 'bg-slate-800 text-slate-300'
              }`}
            >
              Logic
            </button>
            <button
              type="button"
              onClick={() => setRightDeskId('codex-qa')}
              className={`rounded-lg px-2 py-1 text-[11px] font-bold cursor-pointer ${
                rightDeskId === 'codex-qa'
                  ? 'bg-amber-500 text-slate-950'
                  : isLight
                    ? 'bg-white border border-slate-300 text-slate-700'
                    : 'bg-slate-800 text-slate-300'
              }`}
            >
              QA
            </button>
            {rightDeskId === 'codex-logic' && codexTask && codexTask.status !== 'running' && (
              <button
                type="button"
                onClick={() => {
                  setRightDeskId('codex-qa');
                  void sendToCrossReview(codexTask.id);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100 cursor-pointer"
              >
                <ShieldCheck className="h-3 w-3" />
                Soi QA
              </button>
            )}
          </div>
        }
      />
    </div>
  );
}
