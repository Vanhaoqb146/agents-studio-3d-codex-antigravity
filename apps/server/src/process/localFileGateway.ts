import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { discoverGeminiRootDir } from '../config.ts';

export class LocalFileAccessDeniedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LocalFileAccessDeniedError';
  }
}

const PREVIEW_MIME_BY_EXT: Readonly<Record<string, string>> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogg': 'video/ogg',
  '.pdf': 'application/pdf',
};

const TEXT_PREVIEW_EXTS = new Set([
  '.md',
  '.markdown',
  '.txt',
  '.log',
  '.json',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.css',
  '.scss',
  '.html',
  '.htm',
  '.yml',
  '.yaml',
  '.toml',
  '.sql',
  '.sh',
  '.ps1',
  '.bat',
  '.cmd',
  '.csv',
]);

const MAX_TEXT_PREVIEW_BYTES = 512 * 1024;

const SENSITIVE_FILE_PATTERNS: readonly RegExp[] = [
  /^\.env(?:\..+)?$/i,
  /^auth\.json$/i,
  /^oauth_creds\.json$/i,
  /^google_accounts\.json$/i,
  /^id_(?:rsa|ed25519|ecdsa)$/i,
  /\.(?:pem|key|pfx|p12|kdbx)$/i,
];

const BLOCKED_OPEN_EXECUTABLES = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.ps1',
  '.vbs',
  '.msi',
  '.com',
  '.scr',
]);

function normalizeForPrefixCheck(targetPath: string): string {
  const clean = path.resolve(targetPath).replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? clean.toLowerCase() : clean;
}

export function extractReferencedFilePathsFromTexts(texts: readonly string[]): Set<string> {
  const found = new Set<string>();
  const fileUrlRegex = /file:\/\/\/?([^)"'<>`#\r\n]+)/gi;
  const winAbsRegex = /[A-Za-z]:[\\/](?:[^\\/:*?"<>|\r\n`]+?[\\/])*[^\\/:*?"<>|\r\n`]+/g;

  for (const raw of texts) {
    if (!raw) {
      continue;
    }
    let m: RegExpExecArray | null;
    while ((m = fileUrlRegex.exec(raw)) !== null) {
      try {
        const cleanSegment = m[1]!.replace(/[.,;:!?)]+$/, '').trim();
        const candidate = resolveCandidateLocalPath(`file:///${cleanSegment}`);
        found.add(normalizeForPrefixCheck(candidate));
      } catch {
        // Ignore unresolvable URI
      }
    }
    while ((m = winAbsRegex.exec(raw)) !== null) {
      const cleaned = m[0].replace(/[.,;:!?)]+$/, '').trim();
      if (cleaned.length > 3) {
        try {
          found.add(normalizeForPrefixCheck(cleaned));
        } catch {
          // Ignore malformed path
        }
      }
    }
  }
  return found;
}

export function resolveCandidateLocalPath(
  rawInput: string,
  activeWorkspacePath?: string | null,
  geminiRootOverride?: string,
): string {
  let cleaned = rawInput.trim().replace(/^["'<>]+|["'<>]+$/g, '');
  if (!cleaned) {
    throw new Error('Đường dẫn file không được để trống.');
  }

  if (cleaned.toLowerCase().startsWith('file://')) {
    try {
      cleaned = fileURLToPath(cleaned);
    } catch {
      const decoded = decodeURIComponent(cleaned.replace(/^file:\/\/\/?/i, ''));
      cleaned = process.platform === 'win32' ? decoded.replace(/\//g, '\\') : `/${decoded}`;
    }
  }

  cleaned = cleaned
    .replace(/#L\d+(?:-L?\d+)?$/i, '')
    .replace(/^\/+([a-zA-Z]:[\\/])/, '$1')
    .replace(/:\d+(?::\d+)?$/, '');

  const resolved = path.isAbsolute(cleaned)
    ? path.resolve(cleaned)
    : activeWorkspacePath
      ? path.resolve(activeWorkspacePath, cleaned)
      : null;

  if (!resolved) {
    throw new Error('Không thể phân giải đường dẫn tương đối khi chưa mở dự án.');
  }

  // Keep reference to geminiRootOverride unused here; validated in assertSafeLocalFileAccess
  void geminiRootOverride;
  return resolved;
}

export function assertSafeLocalFileAccess(
  rawInput: string,
  options: {
    allowedWorkspaceRoots: readonly string[];
    activeWorkspacePath?: string | null;
    referencedFileTexts?: readonly string[];
    geminiRootOverride?: string;
  },
): string {
  const candidate = resolveCandidateLocalPath(rawInput, options.activeWorkspacePath);
  if (!fs.existsSync(candidate)) {
    throw new Error(`File không tồn tại trên máy: ${candidate}`);
  }

  const realPath = fs.realpathSync(candidate);
  const stat = fs.statSync(realPath);
  if (!stat.isFile()) {
    throw new Error('Đường dẫn không phải là một file hợp lệ.');
  }

  const baseName = path.basename(realPath);
  if (SENSITIVE_FILE_PATTERNS.some((rx) => rx.test(baseName))) {
    throw new LocalFileAccessDeniedError('Từ chối truy cập file cấu hình/bí mật nhạy cảm.');
  }

  const geminiRoot = options.geminiRootOverride ?? discoverGeminiRootDir();
  const rawSafeRoots = [
    ...options.allowedWorkspaceRoots,
    ...(options.activeWorkspacePath ? [options.activeWorkspacePath] : []),
    path.join(geminiRoot, 'antigravity-cli', 'brain'),
    path.join(geminiRoot, 'antigravity', 'brain'),
    os.tmpdir(),
  ];

  const normalizedSafeRoots = rawSafeRoots
    .map((root) => {
      try {
        return fs.existsSync(root)
          ? normalizeForPrefixCheck(fs.realpathSync(root))
          : normalizeForPrefixCheck(root);
      } catch {
        return normalizeForPrefixCheck(root);
      }
    })
    .filter((r) => r.length > 0);

  const normalizedTarget = normalizeForPrefixCheck(realPath);
  const insideSafeRoot = normalizedSafeRoots.some(
    (root) => normalizedTarget === root || normalizedTarget.startsWith(`${root}${path.sep}`),
  );

  if (!insideSafeRoot) {
    const referenced = extractReferencedFilePathsFromTexts(options.referencedFileTexts ?? []);
    const isExplicitTaskArtifact =
      referenced.has(normalizedTarget) || referenced.has(normalizeForPrefixCheck(candidate));
    if (!isExplicitTaskArtifact) {
      throw new LocalFileAccessDeniedError(
        'Từ chối truy cập file nằm ngoài thư mục Dự án và vùng Artifact của Văn Phòng.',
      );
    }
  }

  return realPath;
}

export function resolveSafeLocalMediaFile(
  rawInput: string,
  options: {
    allowedWorkspaceRoots: readonly string[];
    activeWorkspacePath?: string | null;
    referencedFileTexts?: readonly string[];
    geminiRootOverride?: string;
  },
): { filePath: string; mimeType: string; isSvg: boolean; sizeBytes: number } {
  const realPath = assertSafeLocalFileAccess(rawInput, options);
  const ext = path.extname(realPath).toLowerCase();
  const mimeType = PREVIEW_MIME_BY_EXT[ext];
  if (!mimeType) {
    throw new LocalFileAccessDeniedError(`Định dạng "${ext || 'unknown'}" không hỗ trợ xem trực tiếp.`);
  }
  const sizeBytes = fs.statSync(realPath).size;
  return {
    filePath: realPath,
    mimeType,
    isSvg: ext === '.svg',
    sizeBytes,
  };
}

export function readSafeLocalTextFile(
  rawInput: string,
  options: {
    allowedWorkspaceRoots: readonly string[];
    activeWorkspacePath?: string | null;
    referencedFileTexts?: readonly string[];
    geminiRootOverride?: string;
  },
): {
  filePath: string;
  fileName: string;
  ext: string;
  isMarkdown: boolean;
  sizeBytes: number;
  truncated: boolean;
  content: string;
} {
  const realPath = assertSafeLocalFileAccess(rawInput, options);
  const ext = path.extname(realPath).toLowerCase();
  if (!TEXT_PREVIEW_EXTS.has(ext)) {
    throw new LocalFileAccessDeniedError(
      `Định dạng "${ext || 'unknown'}" không phải file văn bản/Markdown hỗ trợ đọc trực tiếp.`,
    );
  }

  const stat = fs.statSync(realPath);
  const bytesToRead = Math.min(stat.size, MAX_TEXT_PREVIEW_BYTES);
  const fd = fs.openSync(realPath, 'r');
  try {
    const buffer = Buffer.alloc(bytesToRead);
    if (bytesToRead > 0) {
      fs.readSync(fd, buffer, 0, bytesToRead, 0);
    }
    if (buffer.includes(0)) {
      throw new LocalFileAccessDeniedError('File chứa dữ liệu nhị phân, không thể đọc dạng văn bản.');
    }
    return {
      filePath: realPath,
      fileName: path.basename(realPath),
      ext,
      isMarkdown: ext === '.md' || ext === '.markdown',
      sizeBytes: stat.size,
      truncated: stat.size > MAX_TEXT_PREVIEW_BYTES,
      content: buffer.toString('utf8'),
    };
  } finally {
    fs.closeSync(fd);
  }
}

export function triggerLocalFileAction(
  rawInput: string,
  action: 'open' | 'reveal' | 'vscode',
  options: {
    allowedWorkspaceRoots: readonly string[];
    activeWorkspacePath?: string | null;
    referencedFileTexts?: readonly string[];
    geminiRootOverride?: string;
  },
): string {
  const realPath = assertSafeLocalFileAccess(rawInput, options);
  const ext = path.extname(realPath).toLowerCase();
  if (action === 'open' && BLOCKED_OPEN_EXECUTABLES.has(ext)) {
    throw new LocalFileAccessDeniedError('Từ chối chạy trực tiếp file thực thi qua nút mở nhanh.');
  }
  if (process.platform !== 'win32') {
    throw new Error('Thao tác mở nhanh file hiện tối ưu cho Windows.');
  }

  if (action === 'reveal') {
    const proc = spawn('explorer.exe', [`/select,${realPath}`], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    });
    proc.unref();
    return realPath;
  }

  if (action === 'open') {
    const proc = spawn('explorer.exe', [realPath], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    });
    proc.unref();
    return realPath;
  }

  const proc = spawn('cmd.exe', ['/c', 'code', realPath], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  proc.unref();
  return realPath;
}
