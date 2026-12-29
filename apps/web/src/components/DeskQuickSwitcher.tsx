import type { DeskId, DeskLiveState } from '@agent-studio/shared';
import { VISUAL_STATE_THEMES, type StudioThemeMode } from '../theme/visualTokens.ts';

export function DeskQuickSwitcher({
  desks,
  activeDeskId,
  themeMode,
  onSelectDesk,
}: {
  readonly desks: readonly DeskLiveState[];
  readonly activeDeskId: DeskId;
  readonly themeMode: StudioThemeMode;
  readonly onSelectDesk: (deskId: DeskId) => void;
}) {
  const isLight = themeMode === 'daylight';

  return (
    <div
      className={`flex items-center gap-1 border-b px-3 py-1.5 text-[11px] ${
        isLight ? 'border-slate-200 bg-slate-100/80' : 'border-slate-800 bg-slate-950/70'
      }`}
    >
      {desks.map((d, idx) => {
        const dTheme = VISUAL_STATE_THEMES[d.visualState];
        const active = d.definition.id === activeDeskId;
        const shortLabel =
          d.definition.id === 'agy-lead'
            ? 'Antigravity'
            : d.definition.id === 'codex-logic'
              ? 'Codex Logic'
              : 'Codex QA';
        return (
          <button
            key={d.definition.id}
            type="button"
            onClick={() => onSelectDesk(d.definition.id)}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1 font-bold transition cursor-pointer ${
              active
                ? isLight
                  ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-300'
                  : 'bg-slate-800 text-white ring-1 ring-slate-700'
                : isLight
                  ? 'text-slate-600 hover:bg-white/60'
                  : 'text-slate-400 hover:bg-slate-900'
            }`}
          >
            <span className={`h-2 w-2 rounded-full shrink-0 ${dTheme.dotClass}`} />
            <span className="truncate">
              #{idx + 1} {shortLabel}
            </span>
          </button>
        );
      })}
    </div>
  );
}
