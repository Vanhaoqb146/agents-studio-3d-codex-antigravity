import { useState } from 'react';
import {
  ExternalLink,
  FileSpreadsheet,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Maximize2,
} from 'lucide-react';
import { studioApi } from '../state/apiClient.ts';
import { useStudioStore } from '../state/studioStore.ts';
import type { StudioThemeMode } from '../theme/visualTokens.ts';

const IMAGE_EXT_REGEX = /\.(?:png|jpe?g|webp|gif|bmp|svg)$/i;
const VIDEO_EXT_REGEX = /\.(?:mp4|webm|ogg)$/i;
const DELIVERABLE_EXT_REGEX = /\.(?:pdf|xlsx?|docx?|pptx?|csv|html?|zip)$/i;
const DOCUMENT_PREVIEW_EXT_REGEX = /\.(?:md|markdown|txt|log)$/i;
const CODE_EXT_REGEX =
  /\.(?:tsx?|jsx?|mjs|cjs|py|json|md|markdown|txt|log|css|scss|toml|ya?ml|sql|ps1|cmd|bat|sh)$/i;

export function stripFileAnchorAndDecode(rawHref: string): string {
  const unwrapped = rawHref.trim().replace(/^<|>$/g, '');
  const withoutHash = unwrapped.replace(/#L\d+(?:-L?\d+)?$/i, '').trim();
  const stripped = withoutHash.replace(/^file:\/\/\/?/i, '');
  let decoded = stripped;
  if (withoutHash.toLowerCase().startsWith('file://') || /%[0-9a-f]{2}/i.test(stripped)) {
    try {
      decoded = decodeURIComponent(stripped);
    } catch {
      decoded = stripped;
    }
  }
  const winNormalized = decoded
    .replace(/^\/+([a-zA-Z]:[\\/])/, '$1')
    .replace(/:\d+(?::\d+)?$/, '');
  return /^[a-zA-Z]:/.test(winNormalized) ? winNormalized.replace(/\//g, '\\') : winNormalized;
}

export function isImageFilePath(filePath: string): boolean {
  return IMAGE_EXT_REGEX.test(stripFileAnchorAndDecode(filePath));
}

export function isVideoFilePath(filePath: string): boolean {
  return VIDEO_EXT_REGEX.test(stripFileAnchorAndDecode(filePath));
}

export function isDocumentPreviewPath(filePath: string): boolean {
  return DOCUMENT_PREVIEW_EXT_REGEX.test(stripFileAnchorAndDecode(filePath));
}

export function isCodeFilePath(filePath: string): boolean {
  return CODE_EXT_REGEX.test(stripFileAnchorAndDecode(filePath));
}

interface DetectedArtifact {
  readonly path: string;
  readonly label: string;
  readonly kind: 'image' | 'video' | 'deliverable';
}

export function extractStandaloneArtifacts(
  content: string,
  alreadyRenderedImagePaths: ReadonlySet<string>,
): DetectedArtifact[] {
  const seen = new Set<string>(
    Array.from(alreadyRenderedImagePaths).map((p) => p.toLowerCase()),
  );
  const found: DetectedArtifact[] = [];

  const pushCandidate = (rawPath: string, customLabel?: string) => {
    const cleanPath = stripFileAnchorAndDecode(rawPath).replace(/[.,;:!?)]+$/, '');
    if (!cleanPath) {
      return;
    }
    const key = cleanPath.toLowerCase();
    if (seen.has(key)) {
      return;
    }
    const kind = IMAGE_EXT_REGEX.test(cleanPath)
      ? 'image'
      : VIDEO_EXT_REGEX.test(cleanPath)
        ? 'video'
        : DELIVERABLE_EXT_REGEX.test(cleanPath)
          ? 'deliverable'
          : null;
    if (!kind) {
      return;
    }
    seen.add(key);
    const baseName = cleanPath.split(/[\\/]/).pop() || cleanPath;
    found.push({
      path: cleanPath,
      label: customLabel?.trim() || baseName,
      kind,
    });
  };

  // 1. Markdown links [label](file:///... or local path) pointing to images, videos or deliverables
  const strippedContent = content.replace(
    /!?\[([^\]\n]*)\]\(([^)\r\n]+)\)/g,
    (fullMatch, label: string, rawHref: string) => {
      const href = rawHref.trim().replace(/^<|>$/g, '');
      if (
        !fullMatch.startsWith('![') &&
        !href.toLowerCase().startsWith('http://') &&
        !href.toLowerCase().startsWith('https://')
      ) {
        pushCandidate(href, label);
      }
      return ' ';
    },
  );

  // 2. Bare Windows absolute paths outside Markdown links (e.g. C:\...\banner.png)
  const winPathRegex =
    /[A-Za-z]:[\\/](?:[^\\/:*?"<>|\r\n`]+?[\\/])*[^\\/:*?"<>|\r\n`\s]+\.(?:png|jpe?g|webp|gif|svg|pdf|xlsx?|docx?|pptx?|csv|html?|mp4|webm|ogg|zip)/gi;
  let pathMatch: RegExpExecArray | null;
  while ((pathMatch = winPathRegex.exec(strippedContent)) !== null) {
    pushCandidate(pathMatch[0]);
  }

  return found;
}

export function InlineLocalImageCard({
  filePath,
  caption,
  themeMode,
}: {
  readonly filePath: string;
  readonly caption?: string;
  readonly themeMode: StudioThemeMode;
}) {
  const openLocalFile = useStudioStore((s) => s.openLocalFile);
  const openImageLightbox = useStudioStore((s) => s.openImageLightbox);
  const [failed, setFailed] = useState(false);
  const isLight = themeMode === 'daylight';
  const cleanPath = stripFileAnchorAndDecode(filePath);
  const fileName = cleanPath.split(/[\\/]/).pop() || cleanPath;

  if (failed) {
    return null;
  }

  return (
    <div
      className={`my-2 overflow-hidden rounded-xl border ${
        isLight ? 'border-slate-200 bg-slate-50' : 'border-slate-700 bg-slate-950/70'
      }`}
    >
      <img
        src={studioApi.buildMediaPreviewUrl(cleanPath)}
        alt={caption || fileName}
        loading="lazy"
        onError={() => setFailed(true)}
        onClick={() => openImageLightbox(cleanPath, caption)}
        className="max-h-80 w-auto max-w-full cursor-zoom-in object-contain mx-auto"
        title="Bấm để phóng to trong Studio"
      />
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-t px-3 py-1.5 text-[11px] ${
          isLight ? 'border-slate-200 bg-white text-slate-600' : 'border-slate-800 text-slate-300'
        }`}
      >
        <span className="inline-flex items-center gap-1 font-semibold truncate" title={cleanPath}>
          <ImageIcon className="h-3.5 w-3.5 text-sky-600 shrink-0" />
          {caption && caption !== fileName ? `${caption} (${fileName})` : fileName}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => openImageLightbox(cleanPath, caption)}
            className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-sky-500 cursor-pointer"
          >
            <Maximize2 className="h-3 w-3" />
            Phóng to
          </button>
          <button
            type="button"
            onClick={() => void openLocalFile(cleanPath, 'open')}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold cursor-pointer ${
              isLight
                ? 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                : 'border-slate-700 bg-slate-800 text-slate-200'
            }`}
            title="Mở bằng trình xem ảnh Windows"
          >
            <ExternalLink className="h-3 w-3" />
            Mở ngoài
          </button>
          <button
            type="button"
            onClick={() => void openLocalFile(cleanPath, 'reveal')}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold cursor-pointer ${
              isLight
                ? 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                : 'border-slate-700 bg-slate-800 text-slate-200'
            }`}
          >
            <FolderOpen className="h-3 w-3" />
            Thư mục
          </button>
        </div>
      </div>
    </div>
  );
}

export function InlineLocalVideoCard({
  filePath,
  label,
  themeMode,
}: {
  readonly filePath: string;
  readonly label?: string;
  readonly themeMode: StudioThemeMode;
}) {
  const openLocalFile = useStudioStore((s) => s.openLocalFile);
  const [failed, setFailed] = useState(false);
  const isLight = themeMode === 'daylight';
  const cleanPath = stripFileAnchorAndDecode(filePath);
  const fileName = cleanPath.split(/[\\/]/).pop() || cleanPath;

  return (
    <div
      className={`my-2 overflow-hidden rounded-xl border ${
        isLight ? 'border-slate-200 bg-slate-50' : 'border-slate-700 bg-slate-950/70'
      }`}
    >
      {!failed ? (
        <video
          src={studioApi.buildMediaPreviewUrl(cleanPath)}
          controls
          preload="metadata"
          onError={() => setFailed(true)}
          className="max-h-80 w-full bg-black object-contain"
        />
      ) : (
        <div className="px-4 py-6 text-center text-xs text-slate-500">
          Không phát trực tiếp được codec video này trên trình duyệt — hãy bấm{' '}
          <strong>Mở trình phát ngoài</strong>.
        </div>
      )}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-t px-3 py-1.5 text-[11px] ${
          isLight ? 'border-slate-200 bg-white text-slate-600' : 'border-slate-800 text-slate-300'
        }`}
      >
        <span className="inline-flex items-center gap-1 font-semibold truncate" title={cleanPath}>
          <Film className="h-3.5 w-3.5 text-violet-600 shrink-0" />
          {label && label !== fileName ? `${label} (${fileName})` : fileName}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void openLocalFile(cleanPath, 'open')}
            className="inline-flex items-center gap-1 rounded-md bg-violet-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-violet-500 cursor-pointer"
          >
            <ExternalLink className="h-3 w-3" />
            Mở trình phát ngoài
          </button>
          <button
            type="button"
            onClick={() => void openLocalFile(cleanPath, 'reveal')}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold cursor-pointer ${
              isLight
                ? 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                : 'border-slate-700 bg-slate-800 text-slate-200'
            }`}
          >
            <FolderOpen className="h-3 w-3" />
            Thư mục
          </button>
        </div>
      </div>
    </div>
  );
}

export function MediaPreviewStrip({
  content,
  renderedInlineImages,
  themeMode,
}: {
  readonly content: string;
  readonly renderedInlineImages: ReadonlySet<string>;
  readonly themeMode: StudioThemeMode;
}) {
  const openLocalFile = useStudioStore((s) => s.openLocalFile);
  const isLight = themeMode === 'daylight';
  const artifacts = extractStandaloneArtifacts(content, renderedInlineImages);

  if (artifacts.length === 0) {
    return null;
  }

  const images = artifacts.filter((a) => a.kind === 'image');
  const videos = artifacts.filter((a) => a.kind === 'video');
  const deliverables = artifacts.filter((a) => a.kind === 'deliverable');

  return (
    <div className="mt-2 space-y-2">
      {images.map((img) => (
        <InlineLocalImageCard
          key={img.path}
          filePath={img.path}
          caption={img.label}
          themeMode={themeMode}
        />
      ))}

      {videos.map((vid) => (
        <InlineLocalVideoCard
          key={vid.path}
          filePath={vid.path}
          label={vid.label}
          themeMode={themeMode}
        />
      ))}

      {deliverables.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1">
          {deliverables.map((file) => (
            <div
              key={file.path}
              className={`inline-flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-[11px] ${
                isLight
                  ? 'border-emerald-200 bg-emerald-50/70 text-slate-800'
                  : 'border-emerald-800/60 bg-emerald-950/40 text-slate-100'
              }`}
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              <span className="max-w-[200px] truncate font-bold" title={file.path}>
                {file.label}
              </span>
              <button
                type="button"
                onClick={() => void openLocalFile(file.path, 'open')}
                className="rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-500 cursor-pointer"
              >
                Mở file
              </button>
              <button
                type="button"
                onClick={() => void openLocalFile(file.path, 'reveal')}
                className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold cursor-pointer ${
                  isLight
                    ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    : 'border-slate-700 bg-slate-800 text-slate-200'
                }`}
                title="Hiện file trong Windows Explorer"
              >
                Thư mục
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
