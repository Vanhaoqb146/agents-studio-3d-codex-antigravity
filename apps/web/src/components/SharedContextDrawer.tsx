import { useEffect, useState } from 'react';
import { AlertTriangle, BookOpen, Lock, RefreshCw, Save, Unlock, X } from 'lucide-react';
import type { DeskId } from '@agent-studio/shared';
import { useStudioStore } from '../state/studioStore.ts';

const DESK_BADGE_STYLES: Record<DeskId, { light: string; dark: string }> = {
  'agy-lead': {
    light: 'bg-sky-100 text-sky-800 border-sky-200',
    dark: 'bg-sky-950/70 text-sky-300 border-sky-800/60',
  },
  'codex-logic': {
    light: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    dark: 'bg-emerald-950/70 text-emerald-300 border-emerald-800/60',
  },
  'codex-qa': {
    light: 'bg-violet-100 text-violet-800 border-violet-200',
    dark: 'bg-violet-950/70 text-violet-300 border-violet-800/60',
  },
};

export function SharedContextDrawer() {
  const isOpen = useStudioStore((s) => s.isContextDrawerOpen);
  const themeMode = useStudioStore((s) => s.themeMode);
  const sharedContext = useStudioStore((s) => s.sharedContext);
  const activeWorkspace = useStudioStore((s) => s.activeWorkspace);
  const toggleContextDrawer = useStudioStore((s) => s.toggleContextDrawer);
  const publishContext = useStudioStore((s) => s.publishContext);
  const unlockDeskZone = useStudioStore((s) => s.unlockDeskZone);
  const refreshProjectMap = useStudioStore((s) => s.refreshProjectMap);
  const setBanner = useStudioStore((s) => s.setBanner);

  const [contractsText, setContractsText] = useState('');
  const [lockedInput, setLockedInput] = useState('');
  const [summaryNote, setSummaryNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [refreshingMap, setRefreshingMap] = useState(false);

  const isLight = themeMode === 'daylight';

  useEffect(() => {
    if (sharedContext) {
      setContractsText(sharedContext.activeContracts);
      setLockedInput(sharedContext.lockedZones['agy-lead'].join(', '));
    }
  }, [sharedContext, isOpen]);

  if (!isOpen) {
    return null;
  }

  const stats = sharedContext?.stats;
  const contractsBudget = stats?.contractsBudget ?? 3200;
  const contractsOverBudget = contractsText.trim().length > contractsBudget;

  const activeLockedDesks = (['agy-lead', 'codex-logic', 'codex-qa'] as DeskId[]).filter(
    (deskId) => (sharedContext?.lockedZones[deskId] ?? []).length > 0,
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const lockedPaths = lockedInput
        .split(/[,\n]/)
        .map((s) => s.trim())
        .filter(Boolean);
      await publishContext({
        fromDeskId: 'agy-lead',
        summary: summaryNote.trim() || 'Cập nhật Hợp đồng chung & Vùng khóa file UI',
        apiContracts: contractsText,
        lockedPaths,
      });
      setSummaryNote('');
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Không thể lưu Ngữ cảnh Chung',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRefreshMap = async () => {
    setRefreshingMap(true);
    try {
      await refreshProjectMap();
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Không thể quét lại Bản đồ Dự án',
      });
    } finally {
      setRefreshingMap(false);
    }
  };

  const handleUnlockAll = async () => {
    try {
      for (const deskId of activeLockedDesks) {
        await unlockDeskZone(deskId);
      }
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Không thể mở khóa vùng file',
      });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-xs">
      <div
        className={`flex h-full w-full max-w-xl flex-col border-l shadow-2xl ${
          isLight
            ? 'border-slate-200 bg-white text-slate-900'
            : 'border-slate-700 bg-slate-900 text-slate-100'
        }`}
      >
        <div
          className={`flex items-center justify-between border-b px-5 py-4 ${
            isLight ? 'border-slate-200 bg-slate-50' : 'border-slate-800 bg-slate-950/60'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-5 w-5 text-sky-600" />
            <div>
              <h2 className="text-sm font-bold">Bộ Nhớ Ngữ Cảnh Chung (3 Tầng)</h2>
              <p className={`text-[11px] ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                Dự án: {activeWorkspace?.name ?? 'Chưa mở'} ·{' '}
                {stats
                  ? `Gói bơm: ~${stats.estimatedTokens} tokens (${stats.capsuleChars}/${stats.capsuleBudget} ký tự)`
                  : 'Tự động bơm gọn vào agent (<1.500 tokens)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => toggleContextDrawer(false)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Layer 1: Project Map */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold">1. Bản đồ Dự án Tinh gọn (Tự tạo)</label>
              <button
                type="button"
                disabled={refreshingMap || !activeWorkspace}
                onClick={() => void handleRefreshMap()}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition cursor-pointer disabled:opacity-50 ${
                  isLight
                    ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                <RefreshCw className={`h-3 w-3 ${refreshingMap ? 'animate-spin' : ''}`} />
                Quét lại bản đồ
              </button>
            </div>
            <pre
              className={`mt-1.5 max-h-40 overflow-auto rounded-xl border p-3 font-mono text-[11px] whitespace-pre-wrap ${
                isLight
                  ? 'border-slate-200 bg-slate-50 text-slate-700'
                  : 'border-slate-800 bg-slate-950 text-slate-300'
              }`}
            >
              {sharedContext?.projectMap ?? 'Chưa khởi tạo bản đồ dự án.'}
            </pre>
          </div>

          {/* Layer 2: Active Contracts */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold">
                2. Hợp đồng API / Types & Quyết định đang chốt (Dùng chung Antigravity ⇄ Codex)
              </label>
              <span
                className={`font-mono text-[10px] font-semibold ${
                  contractsOverBudget
                    ? 'text-amber-600'
                    : isLight
                      ? 'text-slate-500'
                      : 'text-slate-400'
                }`}
              >
                {contractsText.trim().length} / {contractsBudget} ký tự
              </span>
            </div>
            <textarea
              rows={6}
              value={contractsText}
              onChange={(e) => setContractsText(e.target.value)}
              className={`mt-1.5 w-full rounded-xl border p-3 font-mono text-xs focus:border-sky-500 focus:outline-none ${
                isLight
                  ? 'border-slate-300 bg-white text-slate-900'
                  : 'border-slate-700 bg-slate-950 text-slate-100'
              }`}
            />
            {contractsOverBudget && (
              <div
                className={`mt-1.5 flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                  isLight
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'border-amber-500/40 bg-amber-950/40 text-amber-200'
                }`}
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>
                  Vượt ngân sách inline ({contractsBudget} ký tự). Gói bơm sẽ rút gọn phần cuối và
                  chỉ dẫn agent đọc bản đầy đủ tại{' '}
                  <code className="font-mono">.agent-studio/context/active-contracts.md</code>.
                </span>
              </div>
            )}
          </div>

          {/* Layer 3: Locked File Zones */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-bold">
                <Lock className="h-3.5 w-3.5 text-sky-600" />
                3. Vùng File UI Antigravity đang khóa (cách nhau bởi dấu phẩy)
              </label>
              {activeLockedDesks.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleUnlockAll()}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                >
                  <Unlock className="h-3 w-3" />
                  Mở khóa tất cả
                </button>
              )}
            </div>
            <input
              type="text"
              value={lockedInput}
              onChange={(e) => setLockedInput(e.target.value)}
              placeholder="VD: apps/web/src/components, src/pages/Checkout.tsx"
              className={`mt-1.5 w-full rounded-xl border px-3 py-2 text-xs focus:border-sky-500 focus:outline-none ${
                isLight
                  ? 'border-slate-300 bg-white text-slate-900'
                  : 'border-slate-700 bg-slate-950 text-slate-100'
              }`}
            />

            <div className="mt-2 flex flex-wrap gap-2">
              {activeLockedDesks.map((deskId) => {
                const locks = sharedContext?.lockedZones[deskId] ?? [];
                return (
                  <div
                    key={deskId}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] ${
                      isLight
                        ? 'border-amber-300 bg-amber-50 text-amber-900'
                        : 'border-amber-500/40 bg-amber-950/40 text-amber-200'
                    }`}
                  >
                    <span className="font-bold">{deskId}:</span>
                    <span>{locks.join(', ')}</span>
                    <button
                      type="button"
                      onClick={() => void unlockDeskZone(deskId)}
                      className="ml-1 text-rose-600 hover:underline cursor-pointer"
                      title="Mở khóa vùng này"
                    >
                      <Unlock className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <input
              type="text"
              value={summaryNote}
              onChange={(e) => setSummaryNote(e.target.value)}
              placeholder="Ghi chú bàn giao ngắn cho đồng đội (tùy chọn)…"
              className={`w-full rounded-xl border px-3 py-2 text-xs focus:border-sky-500 focus:outline-none ${
                isLight
                  ? 'border-slate-300 bg-white text-slate-900'
                  : 'border-slate-700 bg-slate-950 text-slate-100'
              }`}
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-600 py-2.5 text-xs font-bold text-white shadow hover:bg-sky-500 disabled:opacity-50 cursor-pointer"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Đang lưu…' : 'Lưu vào Bộ Nhớ Chung & Đồng bộ Văn Phòng'}
          </button>

          {/* Recent Handoffs */}
          <div className="pt-2">
            <div className="text-xs font-bold">Lịch sử Bàn giao gần đây</div>
            <div className="mt-2 space-y-2">
              {(sharedContext?.recentHandoffs ?? []).length === 0 ? (
                <p className="text-xs text-slate-500">Chưa có bản ghi bàn giao nào.</p>
              ) : (
                sharedContext!.recentHandoffs.slice(0, 8).map((h) => {
                  const badgeStyle = DESK_BADGE_STYLES[h.fromDeskId];
                  return (
                    <div
                      key={h.id}
                      className={`rounded-xl border p-2.5 text-xs ${
                        isLight ? 'border-slate-200 bg-slate-50' : 'border-slate-800 bg-slate-950/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                            isLight ? badgeStyle.light : badgeStyle.dark
                          }`}
                        >
                          {h.fromDeskId}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {new Date(h.createdAt).toLocaleTimeString('vi-VN')}
                        </span>
                      </div>
                      <p className="mt-1.5 whitespace-pre-line">{h.summary}</p>
                      {h.touchedFiles.length > 0 && (
                        <div className="mt-1 font-mono text-[10px] text-slate-500">
                          Files: {h.touchedFiles.join(', ')}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
