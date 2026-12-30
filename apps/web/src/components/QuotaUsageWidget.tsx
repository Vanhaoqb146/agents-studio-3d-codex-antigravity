import { useState } from 'react';
import { Gauge, RefreshCw } from 'lucide-react';
import type { QuotaUsageSnapshot, UsageBucket } from '@agent-studio/shared';
import { useStudioStore } from '../state/studioStore.ts';
import type { StudioThemeMode } from '../theme/visualTokens.ts';

function getToneClasses(percent: number | null, isLight: boolean): {
  pill: string;
  bar: string;
  text: string;
} {
  if (percent === null) {
    return {
      pill: isLight ? 'border-slate-300 bg-slate-100 text-slate-600' : 'border-slate-700 bg-slate-800 text-slate-400',
      bar: 'bg-slate-400',
      text: 'text-slate-500',
    };
  }
  if (percent >= 50) {
    return {
      pill: isLight ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-emerald-800/70 bg-emerald-950/50 text-emerald-300',
      bar: 'bg-emerald-500',
      text: isLight ? 'text-emerald-700' : 'text-emerald-300',
    };
  }
  if (percent >= 20) {
    return {
      pill: isLight ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-amber-700/70 bg-amber-950/50 text-amber-300',
      bar: 'bg-amber-500',
      text: isLight ? 'text-amber-700' : 'text-amber-300',
    };
  }
  return {
    pill: isLight ? 'border-rose-300 bg-rose-50 text-rose-800' : 'border-rose-700/70 bg-rose-950/50 text-rose-300',
    bar: 'bg-rose-500',
    text: isLight ? 'text-rose-700' : 'text-rose-300',
  };
}

function formatResetTime(iso: string | null): string {
  if (!iso) {
    return '—';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  const diffMs = date.getTime() - Date.now();
  const absText = date.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
  });
  if (diffMs <= 0) {
    return `${absText} (đã tới giờ reset)`;
  }
  const totalMins = Math.round(diffMs / 60_000);
  const days = Math.floor(totalMins / 1440);
  const hours = Math.floor((totalMins % 1440) / 60);
  const mins = totalMins % 60;
  const rel =
    days > 0 ? `còn ${days}d ${hours}h` : hours > 0 ? `còn ${hours}h ${mins}p` : `còn ${mins}p`;
  return `${absText} (${rel})`;
}

function pickGeminiBuckets(quota: QuotaUsageSnapshot | null): {
  fiveHour: UsageBucket | null;
  weekly: UsageBucket | null;
} {
  const gemini = quota?.antigravity.groups.find((g) => g.name.toLowerCase().includes('gemini'));
  if (!gemini) {
    return { fiveHour: null, weekly: null };
  }
  return {
    fiveHour: gemini.buckets.find((b) => b.window === '5h') ?? null,
    weekly: gemini.buckets.find((b) => b.window === 'weekly') ?? null,
  };
}

function UsageBar({
  label,
  percent,
  resetAt,
  themeMode,
}: {
  readonly label: string;
  readonly percent: number | null;
  readonly resetAt: string | null;
  readonly themeMode: StudioThemeMode;
}) {
  const isLight = themeMode === 'daylight';
  const tone = getToneClasses(percent, isLight);
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className={isLight ? 'font-medium text-slate-700' : 'font-medium text-slate-300'}>
          {label}
        </span>
        <span className={`font-bold ${tone.text}`}>
          {percent === null ? '—' : `Còn ${percent}%`}
        </span>
      </div>
      <div
        className={`h-1.5 w-full overflow-hidden rounded-full ${
          isLight ? 'bg-slate-200' : 'bg-slate-800'
        }`}
      >
        <div
          className={`h-full rounded-full transition-all ${tone.bar}`}
          style={{ width: `${Math.max(0, Math.min(100, percent ?? 0))}%` }}
        />
      </div>
      {resetAt && (
        <div className="text-[10px] text-slate-500">Reset: {formatResetTime(resetAt)}</div>
      )}
    </div>
  );
}

export function QuotaUsageWidget() {
  const themeMode = useStudioStore((s) => s.themeMode);
  const quotaUsage = useStudioStore((s) => s.quotaUsage);
  const refreshingQuota = useStudioStore((s) => s.refreshingQuota);
  const refreshQuotaUsage = useStudioStore((s) => s.refreshQuotaUsage);

  const [open, setOpen] = useState(false);
  const isLight = themeMode === 'daylight';

  const { fiveHour: agy5h, weekly: agy7d } = pickGeminiBuckets(quotaUsage);
  const agyMin =
    agy5h && agy7d
      ? Math.min(agy5h.remainingPercent, agy7d.remainingPercent)
      : (agy5h?.remainingPercent ?? agy7d?.remainingPercent ?? null);
  const codexPrimary = quotaUsage?.codex.primaryRemainingPercent ?? null;
  const codexSecondary = quotaUsage?.codex.secondaryRemainingPercent ?? null;
  const codexMin =
    codexPrimary !== null && codexSecondary !== null
      ? Math.min(codexPrimary, codexSecondary)
      : (codexPrimary ?? codexSecondary);

  const agyTone = getToneClasses(agyMin, isLight);
  const codexTone = getToneClasses(codexMin, isLight);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 rounded-xl border px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
          isLight
            ? 'border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100'
            : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
        }`}
        title="Mức quota còn lại của Antigravity & Codex (bấm để xem chi tiết)"
      >
        <Gauge className="h-3.5 w-3.5 text-sky-600 shrink-0" />
        <span className={`rounded-md border px-1.5 py-0.5 text-[10px] ${agyTone.pill}`}>
          AGY {agy5h ? `${agy5h.remainingPercent}%` : '—'}
        </span>
        <span className={`rounded-md border px-1.5 py-0.5 text-[10px] ${codexTone.pill}`}>
          CDX {codexPrimary !== null ? `${codexPrimary}%` : '—'}
        </span>
      </button>

      {open && (
        <div
          className={`absolute right-0 top-11 z-50 w-96 max-w-[92vw] rounded-2xl border p-4 text-xs shadow-2xl backdrop-blur-xl ${
            isLight
              ? 'border-slate-200 bg-white text-slate-900'
              : 'border-slate-700 bg-slate-900/95 text-slate-100'
          }`}
        >
          <div className="flex items-center justify-between border-b border-slate-200/60 pb-2.5">
            <div>
              <div className="font-extrabold">Mức Quota &amp; Giới hạn còn lại</div>
              <div className="text-[10px] text-slate-500">
                Cập nhật:{' '}
                {quotaUsage?.checkedAt
                  ? new Date(quotaUsage.checkedAt).toLocaleTimeString('vi-VN')
                  : '—'}
              </div>
            </div>
            <button
              type="button"
              disabled={refreshingQuota}
              onClick={() => void refreshQuotaUsage()}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold disabled:opacity-50 cursor-pointer ${
                isLight
                  ? 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
                  : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <RefreshCw className={`h-3 w-3 ${refreshingQuota ? 'animate-spin' : ''}`} />
              Làm mới
            </button>
          </div>

          <div className="mt-3 space-y-3">
            {/* Antigravity Section */}
            <div
              className={`rounded-xl border p-3 space-y-2.5 ${
                isLight ? 'border-slate-200 bg-slate-50/70' : 'border-slate-800 bg-slate-950/60'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-sky-600">Antigravity (agy usage)</span>
                <span className="text-[10px] text-slate-500">
                  {quotaUsage?.antigravity.available ? 'Đã đồng bộ CLI' : 'Chưa lấy được'}
                </span>
              </div>

              {quotaUsage?.antigravity.groups.length ? (
                quotaUsage.antigravity.groups.map((group) => (
                  <div key={group.name} className="space-y-1.5 border-t border-slate-200/50 pt-2 first:border-t-0 first:pt-0">
                    <div className="text-[11px] font-bold">{group.name}</div>
                    {group.buckets.map((bucket) => (
                      <UsageBar
                        key={bucket.id}
                        label={
                          bucket.window === '5h'
                            ? 'Hạn mức 5 giờ'
                            : bucket.window === 'weekly'
                              ? 'Hạn mức Tuần'
                              : bucket.label
                        }
                        percent={bucket.remainingPercent}
                        resetAt={bucket.resetAt}
                        themeMode={themeMode}
                      />
                    ))}
                  </div>
                ))
              ) : (
                <p className="text-[11px] text-slate-500">
                  {quotaUsage?.antigravity.planSummary ??
                    quotaUsage?.antigravity.error ??
                    'Bấm Làm mới để đọc quota mới nhất từ agy.exe.'}
                </p>
              )}
            </div>

            {/* Codex Section */}
            <div
              className={`rounded-xl border p-3 space-y-2.5 ${
                isLight ? 'border-slate-200 bg-slate-50/70' : 'border-slate-800 bg-slate-950/60'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-emerald-600">
                  Codex {quotaUsage?.codex.planType ? `(${quotaUsage.codex.planType})` : ''}
                </span>
                <span className="text-[10px] text-slate-500">
                  {quotaUsage?.codex.staleAfterReset
                    ? 'Đã qua reset · chờ lượt mới'
                    : quotaUsage?.codex.lastSampledAt
                      ? `Đo lúc ${new Date(quotaUsage.codex.lastSampledAt).toLocaleTimeString('vi-VN')}`
                      : 'Chưa có log'}
                </span>
              </div>

              {quotaUsage?.codex.available ? (
                <div className="space-y-2">
                  <UsageBar
                    label="Cửa sổ 5 giờ"
                    percent={codexPrimary}
                    resetAt={quotaUsage.codex.primaryResetAt}
                    themeMode={themeMode}
                  />
                  <UsageBar
                    label="Cửa sổ 7 ngày"
                    percent={codexSecondary}
                    resetAt={quotaUsage.codex.secondaryResetAt}
                    themeMode={themeMode}
                  />
                  {quotaUsage.codex.contextWindowTokens ? (
                    <div className="pt-1 text-[10px] text-slate-500">
                      Ngữ cảnh phiên gần nhất:{' '}
                      <span className="font-semibold">
                        {Math.round((quotaUsage.codex.lastContextUsedTokens ?? 0) / 1000)}k /{' '}
                        {Math.round(quotaUsage.codex.contextWindowTokens / 1000)}k tokens
                      </span>
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">
                  Chưa có dữ liệu `rate_limits` trong `~/.codex/sessions`. Sẽ tự cập nhật sau lượt chạy Codex đầu tiên.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
