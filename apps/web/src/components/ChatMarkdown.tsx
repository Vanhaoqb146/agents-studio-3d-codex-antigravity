import type { ReactNode } from 'react';
import { Eye, FolderOpen } from 'lucide-react';
import { useStudioStore } from '../state/studioStore.ts';
import type { StudioThemeMode } from '../theme/visualTokens.ts';
import {
  InlineLocalImageCard,
  MediaPreviewStrip,
  isCodeFilePath,
  isDocumentPreviewPath,
  isImageFilePath,
  stripFileAnchorAndDecode,
} from './MediaPreviewStrip.tsx';
import { parseMarkdownBlocks } from './markdownParser.ts';

function renderInlineMarkdown(
  text: string,
  isLight: boolean,
  themeMode: StudioThemeMode,
  onFileAction: (filePath: string, action: 'open' | 'reveal' | 'vscode') => void,
  onOpenDocumentPreview: (filePath: string) => void,
  onOpenImageLightbox: (filePath: string, caption?: string) => void,
  renderedInlineImages: Set<string>,
): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRegex =
    /(!\[[^\]\n]*\]\([^)\r\n]+\)|<br\s*\/?>|`[^`\n]+`|\*\*[^*\n]+?\*\*|\*(?!\s)[^*\n]*?(?<!\s)\*|\[[^\]\n]+\]\([^)\r\n]+\))/gi;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];

    if (token.startsWith('![')) {
      const imgMatch = /^!\[([^\]\n]*)\]\(([^)\r\n]+)\)$/.exec(token);
      if (imgMatch) {
        const alt = imgMatch[1] ?? '';
        const src = (imgMatch[2] ?? '').trim().replace(/^<|>$/g, '');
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
    } else if (/^<br\s*\/?>$/i.test(token)) {
      nodes.push(<br key={`br-${keyIdx++}`} />);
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
            onOpenDocumentPreview,
            onOpenImageLightbox,
            renderedInlineImages,
          )}
        </strong>,
      );
    } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      nodes.push(
        <em key={`em-${keyIdx++}`} className="italic">
          {renderInlineMarkdown(
            token.slice(1, -1),
            isLight,
            themeMode,
            onFileAction,
            onOpenDocumentPreview,
            onOpenImageLightbox,
            renderedInlineImages,
          )}
        </em>,
      );
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]\n]+)\]\(([^)\r\n]+)\)$/.exec(token);
      if (linkMatch) {
        const label = linkMatch[1] ?? token;
        const href = (linkMatch[2] ?? '').trim().replace(/^<|>$/g, '');
        const isWebUrl =
          href.toLowerCase().startsWith('http://') || href.toLowerCase().startsWith('https://');
        if (!isWebUrl) {
          const cleanLocal = stripFileAnchorAndDecode(href);
          const isDocPreview = isDocumentPreviewPath(cleanLocal);
          const isImg = isImageFilePath(cleanLocal);
          const isCode = isCodeFilePath(cleanLocal);
          const handlePrimaryClick = () => {
            if (isDocPreview) {
              onOpenDocumentPreview(cleanLocal);
            } else if (isImg) {
              onOpenImageLightbox(cleanLocal, label);
            } else {
              onFileAction(cleanLocal, isCode ? 'vscode' : 'open');
            }
          };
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
                onClick={handlePrimaryClick}
                title={
                  isDocPreview
                    ? `Xem tài liệu trong Studio: ${cleanLocal}`
                    : isImg
                      ? `Phóng to ảnh: ${cleanLocal}`
                      : `Bấm để mở: ${cleanLocal}`
                }
                className="hover:underline cursor-pointer"
              >
                {label}
              </button>
              {isCode && !isDocPreview && (
                <button
                  type="button"
                  onClick={() => onOpenDocumentPreview(cleanLocal)}
                  title="Xem nhanh nội dung file trong Studio"
                  className="opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <Eye className="h-3 w-3" />
                </button>
              )}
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

export function ChatMarkdown({
  content,
  themeMode,
}: {
  readonly content: string;
  readonly themeMode: StudioThemeMode;
}) {
  const openLocalFile = useStudioStore((s) => s.openLocalFile);
  const openDocumentPreview = useStudioStore((s) => s.openDocumentPreview);
  const openImageLightbox = useStudioStore((s) => s.openImageLightbox);
  const isLight = themeMode === 'daylight';
  const blocks = parseMarkdownBlocks(content);
  const renderedInlineImages = new Set<string>();
  const handleFileAction = (filePath: string, action: 'open' | 'reveal' | 'vscode') => {
    void openLocalFile(filePath, action);
  };
  const inline = (text: string) =>
    renderInlineMarkdown(
      text,
      isLight,
      themeMode,
      handleFileAction,
      openDocumentPreview,
      openImageLightbox,
      renderedInlineImages,
    );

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
              {inline(block.text)}
            </div>
          );
        }

        if (block.type === 'hr') {
          return (
            <hr
              key={idx}
              className={`my-2 border-0 border-t ${
                isLight ? 'border-slate-200' : 'border-slate-700/80'
              }`}
            />
          );
        }

        if (block.type === 'blockquote') {
          return (
            <blockquote
              key={idx}
              className={`my-1.5 border-l-3 pl-3 py-0.5 italic ${
                isLight
                  ? 'border-sky-400 bg-sky-50/50 text-slate-700'
                  : 'border-sky-500 bg-sky-950/30 text-slate-300'
              }`}
            >
              {block.lines.map((ln, lnIdx) => (
                <span key={lnIdx}>
                  {lnIdx > 0 && <br />}
                  {inline(ln)}
                </span>
              ))}
            </blockquote>
          );
        }

        if (block.type === 'table') {
          return (
            <div
              key={idx}
              className={`my-2 overflow-x-auto rounded-xl border ${
                isLight ? 'border-slate-200 bg-white' : 'border-slate-700 bg-slate-900/80'
              }`}
            >
              <table className="min-w-full border-collapse text-left text-[12px] leading-relaxed">
                <thead>
                  <tr
                    className={
                      isLight
                        ? 'border-b border-slate-200 bg-slate-100/90 text-slate-900'
                        : 'border-b border-slate-700 bg-slate-800/90 text-slate-100'
                    }
                  >
                    {block.headers.map((header, colIdx) => {
                      const align = block.alignments[colIdx] ?? 'left';
                      const alignClass =
                        align === 'center'
                          ? 'text-center'
                          : align === 'right'
                            ? 'text-right'
                            : 'text-left';
                      return (
                        <th
                          key={colIdx}
                          className={`min-w-[110px] px-3 py-2 align-top font-bold ${alignClass} ${
                            colIdx > 0
                              ? isLight
                                ? 'border-l border-slate-200/80'
                                : 'border-l border-slate-700/80'
                              : ''
                          }`}
                        >
                          {inline(header)}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rowIdx) => (
                    <tr
                      key={rowIdx}
                      className={`border-t ${
                        isLight
                          ? 'border-slate-200/80 even:bg-slate-50/70'
                          : 'border-slate-800 even:bg-slate-800/35'
                      }`}
                    >
                      {row.map((cell, colIdx) => {
                        const align = block.alignments[colIdx] ?? 'left';
                        const alignClass =
                          align === 'center'
                            ? 'text-center'
                            : align === 'right'
                              ? 'text-right'
                              : 'text-left';
                        return (
                          <td
                            key={colIdx}
                            className={`min-w-[120px] px-3 py-2 align-top break-words ${alignClass} ${
                              colIdx > 0
                                ? isLight
                                  ? 'border-l border-slate-200/70'
                                  : 'border-l border-slate-800/90'
                                : ''
                            }`}
                          >
                            {inline(cell)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        if (block.type === 'ul') {
          return (
            <ul key={idx} className="list-disc space-y-1 pl-5">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>
                  {inline(item)}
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
                  {inline(item)}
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
                {inline(ln)}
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
