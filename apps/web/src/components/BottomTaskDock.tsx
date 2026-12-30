import { OctagonX, Radio } from 'lucide-react';
import { useStudioStore } from '../state/studioStore.ts';
import { VISUAL_STATE_THEMES } from '../theme/visualTokens.ts';

export function BottomTaskDock() {
  const desks = useStudioStore((s) => s.desks);
  const themeMode = useStudioStore((s) => s.themeMode);
  const selectedDeskId = useStudioStore((s) => s.selectedDeskId);
  const liveAppPulses = useStudioStore((s) => s.liveAppPulses);
  const selectDesk = useStudioStore((s) => s.selectDesk);
  const interruptTask = useStudioStore((s) => s.interruptTask);

  const isLight = themeMode === 'daylight';

  return (
    <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-20 flex flex-col gap-1.5">
      {liveAppPulses[0] && (
        <div
          className={`pointer-events-auto inline-flex items-center gap-2 self-start rounded-full border px-3 py-1 text-[11px] shadow-md backdrop-blur-md ${
            isLight
              ? 'border-indigo-200 bg-white/92 text-slate-700'
              : 'border-indigo-500/30 bg-slate-900/90 text-slate-300'
          }`}
        >
          <Radio className="h-3 w-3 text-indigo-500 animate-pulse" />
          <span className="font-bold text-indigo-600">Antigravity App:</span>
          <span className="max-w-xs truncate">{liveAppPulses[0].summary}</span>
        </div>
      )}

      <div
        className={`pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-2xl border p-1.5 shadow-xl backdrop-blur-xl ${
          isLight
            ? 'border-slate-300/90 bg-white/92 text-slate-900'
            : 'border-slate-800/90 bg-slate-900/90 text-slate-100'
        }`}
      >
        {desks.map((desk, index) => {
          const theme = VISUAL_STATE_THEMES[desk.visualState];
          const isSelected = selectedDeskId === desk.definition.id;

          return (
            <div
              key={desk.definition.id}
              onClick={() => selectDesk(desk.definition.id)}
              className={`flex min-w-[118px] flex-1 items-center gap-2 rounded-xl border px-2.5 py-1.5 transition cursor-pointer ${
                isLight
                  ? isSelected
                    ? 'border-sky-500 bg-sky-50/90 ring-1 ring-sky-500/30'
                    : 'border-slate-200 bg-slate-50/90 hover:border-sky-400'
                  : isSelected
                    ? 'border-sky-400 bg-slate-800'
                    : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
              }`}
              title={`Phím tắt Alt+${index + 1} — ${desk.definition.title}`}
            >
              <span className={`h-2 w-2 rounded-full shrink-0 ${theme.dotClass}`} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1">
                  <span className="text-[10px] font-mono font-bold text-slate-400">#{index + 1}</span>
                  <span className="text-[11px] font-bold truncate">
                    {desk.definition.title}
                  </span>
                </div>
                <div
                  className={`text-[10px] font-medium truncate ${
                    isLight ? 'text-slate-600' : 'text-slate-400'
                  }`}
                >
                  {desk.modelConfig.model ?? theme.label}
                </div>
              </div>

              {theme.isBusy && desk.activeTaskId && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void interruptTask(desk.activeTaskId!);
                  }}
                  className="shrink-0 rounded-md bg-rose-600 p-1 text-white hover:bg-rose-500 cursor-pointer"
                  title="Ngắt ngay tiến trình bàn này"
                >
                  <OctagonX className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
