import type { ReactNode } from 'react';
import { FolderOpen } from 'lucide-react';
import { useStudioStore } from '../state/studioStore.ts';
import type { StudioThemeMode } from '../theme/visualTokens.ts';
import {
  InlineLocalImageCard,
  MediaPreviewStrip,
  isCodeFilePath,
  stripFileAnchorAndDecode,
} from './MediaPreviewStrip.tsx';

function renderInlineMarkdown(
  text: string,
  isLight: boolean,
  themeMode: StudioThemeMode,
  onFileAction: (filePath: string, action: 'open' | 'reveal' | 'vscode') => void,
  renderedInlineImages: Set<string>,
): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRegex =
    /(!\[[^\]\n]*\]\([^)\s]+\)|`[^`\n]+`|\*\*[^*\n]+?\*\*|\[[^\]\n]+\]\([^)\s]+\))/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];

    if (token.startsWith('![')) {
      const imgMatch = /^!\[([^\]\n]*)\]\(([^)\s]+)\)$/.exec(token);
      if (imgMatch) {
        const alt = imgMatch[1] ?? '';
        const src = imgMatch[2] ?? '';
        if (src.toLowerCase().startsWith('http://') || src.toLowerCase().startsWith('https://')) {
          nodes.push(
            <img
              key={`img-${keyIdx++}`}
              src={src}
              alt={alt}
              loading="lazy"
              className="my-2 max-h-80 max-w-full rounded-xl border border-slate-200 object-contain"
            />,
          );
        } else {
          const cleanLocal = stripFileAnchorAndDecode(src);
          renderedInlineImages.add(cleanLocal.toLowerCase());
          nodes.push(
            <InlineLocalImageCard
              key={`limg-${keyIdx++}`}
              filePath={cleanLocal}
              caption={alt}
              themeMode={themeMode}
            />,
          );
        }
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`c-${keyIdx++}`}
          className={`rounded px-1 py-0.5 font-mono text-[11px] ${
            isLight ? 'bg-slate-200/80 text-slate-900' : 'bg-slate-800 text-sky-200'
          }`}
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`b-${keyIdx++}`} className="font-bold">
          {renderInlineMarkdown(
            token.slice(2, -2),
            isLight,
            themeMode,
            onFileAction,
            renderedInlineImages,
          )}
        </strong>,
      );
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]\n]+)\]\(([^)\s]+)\)$/.exec(token);
      if (linkMatch) {
        const label = linkMatch[1] ?? token;
        const href = linkMatch[2] ?? '';
        const isWebUrl =
          href.toLowerCase().startsWith('http://') || href.toLowerCase().startsWith('https://');
        if (!isWebUrl) {
          const cleanLocal = stripFileAnchorAndDecode(href);
          const primaryAction = isCodeFilePath(cleanLocal) ? 'vscode' : 'open';
          nodes.push(
            <span
              key={`f-${keyIdx++}`}
              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 align-baseline font-mono text-[11px] font-semibold ${
                isLight
                  ? 'border-sky-200 bg-sky-50 text-sky-700'
                  : 'border-sky-800/70 bg-sky-950/60 text-sky-300'
              }`}
            >
              <button
                type="button"
                onClick={() => onFileAction(cleanLocal, primaryAction)}
                title={`Bấm để mở: ${cleanLocal}`}
                className="hover:underline cursor-pointer"
              >
                {label}
              </button>
              <button
                type="button"
                onClick={() => onFileAction(cleanLocal, 'reveal')}
                title="Hiện trong Windows Explorer"
                className="opacity-70 hover:opacity-100 cursor-pointer"
              >
                <FolderOpen className="h-3 w-3" />
              </button>
            </span>,
          );
        } else {
          nodes.push(
            <a
              key={`a-${keyIdx++}`}
              href={href}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-sky-600 underline hover:text-sky-500"
            >
              {label}
            </a>,
          );
        }
      } else {
        nodes.push(token);
      }
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

type BlockNode =
  | { type: 'code'; lang: string; code: string }
  | { type: 'heading'; level: number; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'paragraph'; lines: string[] };

function parseMarkdownBlocks(raw: string): BlockNode[] {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const blocks: BlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith('```')) {
        codeLines.push(lines[i] ?? '');
        i += 1;
      }
      if (i < lines.length) {
        i += 1;
      }
      blocks.push({ type: 'code', lang, code: codeLines.join('\n') });
      continue;
    }

    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1]?.length ?? 3,
        text: headingMatch[2] ?? '',
      });
      i += 1;
      continue;
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test((lines[i] ?? '').trim())) {
        items.push((lines[i] ?? '').trim().replace(/^[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test((lines[i] ?? '').trim())) {
        items.push((lines[i] ?? '').trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = (lines[i] ?? '').trim();
      if (
        !cur ||
        cur.startsWith('```') ||
        /^#{1,4}\s+/.test(cur) ||
        /^[-*•]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur)
      ) {
        break;
      }
      paraLines.push(lines[i] ?? '');
      i += 1;
    }
    blocks.push({ type: 'paragraph', lines: paraLines });
  }

  return blocks;
}

export function ChatMarkdown({
  content,
  themeMode,
}: {
  readonly content: string;
  readonly themeMode: StudioThemeMode;
}) {
  const openLocalFile = useStudioStore((s) => s.openLocalFile);
  const isLight = themeMode === 'daylight';
  const blocks = parseMarkdownBlocks(content);
  const renderedInlineImages = new Set<string>();
  const handleFileAction = (filePath: string, action: 'open' | 'reveal' | 'vscode') => {
    void openLocalFile(filePath, action);
  };

  return (
    <div className="space-y-2 text-[13px] leading-relaxed break-words">
      {blocks.map((block, idx) => {
        if (block.type === 'code') {
          return (
            <div
              key={idx}
              className={`overflow-hidden rounded-xl border ${
                isLight
                  ? 'border-slate-300 bg-slate-900 text-slate-100'
                  : 'border-slate-700 bg-slate-950 text-slate-200'
              }`}
            >
              {block.lang && (
                <div className="border-b border-slate-800 px-3 py-1 font-mono text-[10px] uppercase text-slate-400">
                  {block.lang}
                </div>
              )}
              <pre className="overflow-x-auto p-3 font-mono text-[11px] leading-relaxed">
                <code>{block.code}</code>
              </pre>
            </div>
          );
        }

        if (block.type === 'heading') {
          const sizeClass =
            block.level <= 2 ? 'text-sm font-extrabold pt-1' : 'text-[13px] font-bold pt-0.5';
          return (
            <div key={idx} className={sizeClass}>
              {renderInlineMarkdown(
                block.text,
                isLight,
                themeMode,
                handleFileAction,
                renderedInlineImages,
              )}
            </div>
          );
        }

        if (block.type === 'ul') {
          return (
            <ul key={idx} className="list-disc space-y-1 pl-5">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>
                  {renderInlineMarkdown(
                    item,
                    isLight,
                    themeMode,
                    handleFileAction,
                    renderedInlineImages,
                  )}
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'ol') {
          return (
            <ol key={idx} className="list-decimal space-y-1 pl-5">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>
                  {renderInlineMarkdown(
                    item,
                    isLight,
                    themeMode,
                    handleFileAction,
                    renderedInlineImages,
                  )}
                </li>
              ))}
            </ol>
          );
        }

        return (
          <div key={idx} className="whitespace-pre-wrap">
            {block.lines.map((ln, lnIdx) => (
              <span key={lnIdx}>
                {lnIdx > 0 && <br />}
                {renderInlineMarkdown(
                  ln,
                  isLight,
                  themeMode,
                  handleFileAction,
                  renderedInlineImages,
                )}
              </span>
            ))}
          </div>
        );
      })}

      <MediaPreviewStrip
        content={content}
        renderedInlineImages={renderedInlineImages}
        themeMode={themeMode}
      />
    </div>
  );
}
