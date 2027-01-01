import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ImagePlus, Link2, Network, Send, TerminalSquare, X } from 'lucide-react';
import type {
  DeskId,
  IsolationMode,
  PastedImageAttachment,
  ReasoningEffort,
} from '@agent-studio/shared';
import { useStudioStore } from '../state/studioStore.ts';

interface CodexComposerProps {
  readonly deskId: DeskId;
  readonly resumeThreadId?: string | null;
  readonly activeTaskIdForSteer?: string | null;
  readonly placeholder?: string;
  readonly compact?: boolean;
  readonly onSubmitted?: () => void;
}

const EFFORT_OPTIONS: readonly { value: ReasoningEffort; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'xhigh', label: 'Extra' },
];

export function CodexComposer({
  deskId,
  resumeThreadId = null,
  activeTaskIdForSteer = null,
  placeholder,
  compact = false,
  onSubmitted,
}: CodexComposerProps) {
  const themeMode = useStudioStore((s) => s.themeMode);
  const activeWorkspace = useStudioStore((s) => s.activeWorkspace);
  const desks = useStudioStore((s) => s.desks);
  const modelCatalog = useStudioStore((s) => s.modelCatalog);
  const quotaUsage = useStudioStore((s) => s.quotaUsage);
  const runtimeHealth = useStudioStore((s) => s.runtimeHealth);
  const updateDeskModel = useStudioStore((s) => s.updateDeskModel);
  const dispatchTask = useStudioStore((s) => s.dispatchTask);
  const steerTask = useStudioStore((s) => s.steerTask);
  const setBanner = useStudioStore((s) => s.setBanner);

  const desk = desks.find((d) => d.definition.id === deskId);
  const isAntigravity = desk?.definition.engine === 'antigravity';
  const isLight = themeMode === 'daylight';

  const availableModels = isAntigravity
    ? (modelCatalog?.agyModels ?? [])
    : (modelCatalog?.codexModels ?? []);

  const defaultSlug = isAntigravity
    ? (desk?.modelConfig.model ?? '')
    : (desk?.modelConfig.model ?? modelCatalog?.defaultCodexModel ?? '');

  const cliReady = isAntigravity
    ? Boolean(runtimeHealth?.antigravityCli.available)
    : Boolean(runtimeHealth?.codex.available);
  const isDryRunFallback = runtimeHealth !== null && !cliReady;

  const [prompt, setPrompt] = useState('');
  const [model, setModel] = useState<string>(defaultSlug);
  const [effort, setEffort] = useState<ReasoningEffort>(desk?.modelConfig.effort ?? 'high');
  const [isolationMode, setIsolationMode] = useState<IsolationMode>(
    desk?.definition.defaultIsolation ?? 'shared-lock',
  );
  const [injectSharedContext, setInjectSharedContext] = useState(true);
  const [fullApproval, setFullApproval] = useState(true);
  const [autoOrchestrate, setAutoOrchestrate] = useState(true);
  const [images, setImages] = useState<PastedImageAttachment[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (desk) {
      setModel(
        isAntigravity
          ? (desk.modelConfig.model ?? '')
          : (desk.modelConfig.model ?? modelCatalog?.defaultCodexModel ?? ''),
      );
      setEffort(desk.modelConfig.effort);
      setIsolationMode(desk.definition.defaultIsolation);
    }
  }, [
    desk?.definition.id,
    desk?.modelConfig.model,
    desk?.modelConfig.effort,
    isAntigravity,
    modelCatalog?.defaultCodexModel,
  ]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) {
      return;
    }
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [prompt]);

  const handleModelChange = (nextModel: string, nextEffort: ReasoningEffort) => {
    setModel(nextModel);
    setEffort(nextEffort);
    void updateDeskModel(deskId, { model: nextModel || null, effort: nextEffort }).catch(() => {
      // Non-fatal
    });
  };

  const appendImageFiles = (files: readonly File[]) => {
    for (const file of files) {
      if (!file.type.startsWith('image/')) {
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setImages((prev) =>
            prev.length >= 4
              ? prev
              : [
                  ...prev,
                  {
                    name: file.name || `paste-${Date.now()}.png`,
                    dataUrl: reader.result as string,
                  },
                ],
          );
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData.items);
    const imageFiles = items
      .filter((item) => item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter((f): f is File => Boolean(f));
    if (imageFiles.length === 0) {
      return;
    }
    e.preventDefault();
    appendImageFiles(imageFiles);
  };

  const submitPrompt = async () => {
    if (!prompt.trim() || !activeWorkspace || submitting) {
      return;
    }
    setSubmitting(true);
    try {
      const text = prompt.trim();
      if (activeTaskIdForSteer) {
        await steerTask(activeTaskIdForSteer, text, {
          model: model || null,
          effort,
          imageBase64List: images,
          fullApproval,
          ...(isAntigravity ? { autoOrchestrate } : {}),
        });
      } else {
        await dispatchTask({
          workspaceId: activeWorkspace.id,
          deskId,
          prompt: text,
          isolationMode,
          model: model || null,
          effort,
          resumeThreadId: resumeThreadId ?? undefined,
          imageBase64List: images,
          injectSharedContext,
          fullApproval: isolationMode !== 'direct-readonly' && fullApproval,
          ...(isAntigravity
            ? { autoOrchestrate: isolationMode !== 'direct-readonly' && autoOrchestrate }
            : {}),
          dryRun: isDryRunFallback,
        });
      }
      setPrompt('');
      setImages([]);
      onSubmitted?.();
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Không thể gửi lệnh thực thi',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const selectClass = isLight
    ? 'max-w-[205px] rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 focus:border-sky-500 focus:outline-none'
    : 'max-w-[205px] rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-200 focus:border-sky-400 focus:outline-none';

  const engineLabel = isAntigravity ? 'Antigravity' : 'Codex';
  const showEffortSelector =
    !isAntigravity ||
    (!/-(low|medium|high|xhigh|max)$/i.test(model) && !/orchestrator/i.test(model));

  const agyDefaultModels = availableModels.filter((m) => !m.slug);
  const agyGeminiModels = availableModels.filter((m) => m.slug.startsWith('gemini'));
  const agyPartnerModels = availableModels.filter(
    (m) => m.slug && !m.slug.startsWith('gemini'),
  );
  const gemini5h = quotaUsage?.antigravity.groups
    .find((g) => g.name.toLowerCase().includes('gemini'))
    ?.buckets.find((b) => b.window === '5h')?.remainingPercent;
  const partner5h = quotaUsage?.antigravity.groups
    .find((g) => !g.name.toLowerCase().includes('gemini'))
    ?.buckets.find((b) => b.window === '5h')?.remainingPercent;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submitPrompt();
      }}
      className="space-y-2"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <select
          aria-label={`Chọn Model ${engineLabel}`}
          value={model}
          onChange={(e) => handleModelChange(e.target.value, effort)}
          className={selectClass}
          title={
            isAntigravity
              ? 'Chọn trực tiếp Gemini (Neon/Carbon/Helium/Hydrogen/Orchestrator) hoặc Claude (Opus/Sonnet 5.5), hoặc dùng mặc định theo App'
              : 'Chọn model Codex'
          }
        >
          {isAntigravity ? (
            <>
              {agyDefaultModels.map((m) => (
                <option key={m.slug || 'default'} value={m.slug}>
                  {m.displayName}
                </option>
              ))}
              {agyGeminiModels.length > 0 && (
                <optgroup label="Gemini Models (Neon · Carbon · Helium · Hydrogen)">
                  {agyGeminiModels.map((m) => (
                    <option key={m.slug} value={m.slug}>
                      {m.displayName}
                    </option>
                  ))}
                </optgroup>
              )}
              {agyPartnerModels.length > 0 && (
                <optgroup label="Claude & Đối tác (Opus / Sonnet)">
                  {agyPartnerModels.map((m) => (
                    <option key={m.slug} value={m.slug}>
                      {m.displayName}
                    </option>
                  ))}
                </optgroup>
              )}
            </>
          ) : (
            availableModels.map((m) => (
              <option key={m.slug || 'default'} value={m.slug}>
                {m.displayName}
              </option>
            ))
          )}
        </select>

        {isAntigravity && (gemini5h !== undefined || partner5h !== undefined) && (
          <span
            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
              isLight
                ? 'border-slate-200 bg-slate-50 text-slate-600'
                : 'border-slate-700 bg-slate-900 text-slate-300'
            }`}
            title="Hạn mức 5h còn lại theo từng nhóm model Antigravity"
          >
            {gemini5h !== undefined ? `G: ${gemini5h}%` : ''}
            {gemini5h !== undefined && partner5h !== undefined ? ' · ' : ''}
            {partner5h !== undefined ? `C: ${partner5h}%` : ''}
          </span>
        )}

        {showEffortSelector && (
          <select
            aria-label="Chọn mức suy luận"
            value={effort}
            onChange={(e) => handleModelChange(model, e.target.value as ReasoningEffort)}
            className={selectClass}
          >
            {EFFORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                Effort: {opt.label}
              </option>
            ))}
          </select>
        )}

        {!activeTaskIdForSteer && (
          <select
            aria-label="Chế độ cô lập file"
            value={isolationMode}
            onChange={(e) => setIsolationMode(e.target.value as IsolationMode)}
            className={selectClass}
          >
            <option value="shared-lock">Chung repo + Khóa file</option>
            <option value="worktree">Git Worktree riêng</option>
            <option value="direct-readonly">Chỉ đọc (Read-only)</option>
          </select>
        )}

        <div className="ml-auto flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const selected = Array.from(e.target.files ?? []);
              appendImageFiles(selected);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
              isLight
                ? 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
            title="Chọn ảnh từ máy hoặc nhấn Ctrl+V để dán ảnh chụp màn hình"
          >
            <ImagePlus className="h-3 w-3 text-sky-600" />
            Ảnh
          </button>

          {isAntigravity && isolationMode !== 'direct-readonly' && (
            <label
              className={`inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer ${
                autoOrchestrate
                  ? isLight
                    ? 'text-sky-700'
                    : 'text-sky-300'
                  : isLight
                    ? 'text-slate-500'
                    : 'text-slate-400'
              }`}
              title="Trưởng nhóm tự động: Việc nhỏ tự làm; việc đa vùng tự chốt API Contract, khóa file UI và chia Backend/QA sang Codex chạy song song"
            >
              <input
                type="checkbox"
                checked={autoOrchestrate}
                onChange={(e) => setAutoOrchestrate(e.target.checked)}
                className="accent-sky-600"
              />
              <Network className="h-3 w-3 text-sky-600" />
              Tự điều phối
            </label>
          )}

          {isolationMode !== 'direct-readonly' && (
            <label
              className={`inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer ${
                isLight ? 'text-slate-600' : 'text-slate-400'
              }`}
              title="Cho phép tự thực thi lệnh Terminal, tạo ảnh AI, trình duyệt và xuất file đầy đủ như trên App"
            >
              <input
                type="checkbox"
                checked={fullApproval}
                onChange={(e) => setFullApproval(e.target.checked)}
                className="accent-emerald-600"
              />
              <TerminalSquare className="h-3 w-3 text-emerald-600" />
              Chạy lệnh &amp; Tool
            </label>
          )}

          <label
            className={`inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer ${
              isLight ? 'text-slate-600' : 'text-slate-400'
            }`}
            title="Đính kèm Ngữ cảnh Chung 3 tầng giữa Antigravity & Codex"
          >
            <input
              type="checkbox"
              checked={injectSharedContext}
              onChange={(e) => setInjectSharedContext(e.target.checked)}
              className="accent-sky-600"
            />
            <Link2 className="h-3 w-3 text-sky-600" />
            Ngữ cảnh chung
          </label>
        </div>
      </div>

      {isDryRunFallback && (
        <div className="flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>Chưa phát hiện CLI của bàn này — tạm chạy chế độ mô phỏng.</span>
        </div>
      )}

      {images.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {images.map((img, idx) => (
            <div
              key={`${img.name}-${idx}`}
              className="relative h-14 w-20 overflow-hidden rounded-lg border border-sky-400/60"
            >
              <img src={img.dataUrl} alt={img.name} className="h-full w-full object-cover" />
              <button
                type="button"
                onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                className="absolute right-0.5 top-0.5 rounded-full bg-slate-900/80 p-0.5 text-white hover:bg-rose-600 cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-end gap-2">
        <textarea
          ref={textareaRef}
          rows={compact ? 2 : 3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onPaste={handlePaste}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) {
              return;
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void submitPrompt();
            }
          }}
          placeholder={
            placeholder ??
            (activeTaskIdForSteer
              ? `Chat tiếp với ${engineLabel}… (Enter gửi · Shift+Enter xuống dòng · Ctrl+V dán ảnh)`
              : `Nhập yêu cầu cho ${engineLabel}… (Enter gửi · Shift+Enter xuống dòng · Ctrl+V dán ảnh)`)
          }
          className={`max-h-40 min-h-[44px] flex-1 resize-none rounded-xl border px-3 py-2 text-xs leading-relaxed focus:border-sky-500 focus:outline-none ${
            isLight
              ? 'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400'
              : 'border-slate-700 bg-slate-950 text-slate-100 placeholder:text-slate-500'
          }`}
        />

        <button
          type="submit"
          disabled={submitting || !prompt.trim()}
          className={`inline-flex h-11 items-center gap-1.5 rounded-xl px-4 text-xs font-bold text-white shadow disabled:opacity-50 cursor-pointer shrink-0 ${
            isAntigravity ? 'bg-sky-600 hover:bg-sky-500' : 'bg-emerald-600 hover:bg-emerald-500'
          }`}
        >
          <Send className="h-3.5 w-3.5" />
          {activeTaskIdForSteer ? 'Gửi' : `Gửi ${engineLabel}`}
        </button>
      </div>
    </form>
  );
}
