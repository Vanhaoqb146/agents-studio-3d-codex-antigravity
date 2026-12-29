import { useEffect, useState } from 'react';
import { BookOpen, Lock, Save, Unlock, X } from 'lucide-react';
import type { DeskId } from '@agent-studio/shared';
import { useStudioStore } from '../state/studioStore.ts';

export function SharedContextDrawer() {
  const isOpen = useStudioStore((s) => s.isContextDrawerOpen);
  const themeMode = useStudioStore((s) => s.themeMode);
  const sharedContext = useStudioStore((s) => s.sharedContext);
  const activeWorkspace = useStudioStore((s) => s.activeWorkspace);
  const toggleContextDrawer = useStudioStore((s) => s.toggleContextDrawer);
  const publishContext = useStudioStore((s) => s.publishContext);
  const unlockDeskZone = useStudioStore((s) => s.unlockDeskZone);
  const setBanner = useStudioStore((s) => s.setBanner);

  const [contractsText, setContractsText] = useState('');
  const [lockedInput, setLockedInput] = useState('');
  const [summaryNote, setSummaryNote] = useState('');
  const [saving, setSaving] = useState(false);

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
                Dự án: {activeWorkspace?.name ?? 'Chưa mở'} · Tự động bơm gọn vào Codex (&lt;1.500 tokens)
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
            <label className="text-xs font-bold">1. Bản đồ Dự án Tinh gọn (Tự tạo)</label>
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
            <label className="text-xs font-bold">
              2. Hợp đồng API / Types & Quyết định đang chốt (Dùng chung Em ⇄ Codex)
            </label>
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
          </div>

          {/* Layer 3: Locked File Zones */}
          <div>
            <label className="flex items-center gap-1.5 text-xs font-bold">
              <Lock className="h-3.5 w-3.5 text-sky-600" />
              3. Vùng File UI Antigravity đang khóa (cách nhau bởi dấu phẩy)
            </label>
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
              {(['agy-lead', 'codex-logic', 'codex-qa'] as DeskId[]).map((deskId) => {
                const locks = sharedContext?.lockedZones[deskId] ?? [];
                if (locks.length === 0) {
                  return null;
                }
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
                sharedContext!.recentHandoffs.slice(0, 6).map((h) => (
                  <div
                    key={h.id}
                    className={`rounded-xl border p-2.5 text-xs ${
                      isLight ? 'border-slate-200 bg-slate-50' : 'border-slate-800 bg-slate-950/60'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-bold text-sky-600">
                      <span>{h.fromDeskId}</span>
                      <span className="text-slate-400">
                        {new Date(h.createdAt).toLocaleTimeString('vi-VN')}
                      </span>
                    </div>
                    <p className="mt-1">{h.summary}</p>
                    {h.touchedFiles.length > 0 && (
                      <div className="mt-1 font-mono text-[10px] text-slate-500">
                        Files: {h.touchedFiles.join(', ')}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
