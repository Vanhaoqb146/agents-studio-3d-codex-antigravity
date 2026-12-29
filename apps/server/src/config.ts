import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(currentDir, '../../..');
export const STUDIO_DATA_DIR = path.join(PROJECT_ROOT, '.agent-studio');
export const SQLITE_DB_PATH = path.join(STUDIO_DATA_DIR, 'studio.sqlite');

export const SERVER_HOST = '127.0.0.1';
export const SERVER_PORT = Number(process.env['AGENT_STUDIO_PORT'] ?? 4747);

export const ALLOWED_LOCAL_ORIGINS = new Set([
  'http://127.0.0.1:5173',
  'http://localhost:5173',
  'http://127.0.0.1:4173',
  'http://localhost:4173',
  `http://127.0.0.1:${SERVER_PORT}`,
  `http://localhost:${SERVER_PORT}`,
]);

function findExecutableOnPath(executableName: string): string | null {
  const locator = process.platform === 'win32' ? 'where.exe' : 'which';
  const res = spawnSync(locator, [executableName], {
    encoding: 'utf8',
    timeout: 3000,
    windowsHide: true,
  });
  if (res.status !== 0 || !res.stdout) {
    return null;
  }
  const firstMatch = res.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0 && fs.existsSync(line));
  return firstMatch ?? null;
}

function findBundledCodexInExtensionRoot(extensionsDir: string): string | null {
  if (!fs.existsSync(extensionsDir)) {
    return null;
  }
  const candidates = fs
    .readdirSync(extensionsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith('openai.chatgpt-'))
    .map((entry) => entry.name)
    .sort()
    .reverse();

  const binaryName = process.platform === 'win32' ? 'codex.exe' : 'codex';
  const platformFolder =
    process.platform === 'win32' ? 'windows-x86_64' : `${process.platform}-${process.arch}`;

  for (const folder of candidates) {
    const candidatePath = path.join(extensionsDir, folder, 'bin', platformFolder, binaryName);
    if (fs.existsSync(candidatePath)) {
      return candidatePath;
    }
  }
  return null;
}

function findBundledCodexInDesktopRoot(localAppData: string): string | null {
  const binRoot = path.join(localAppData, 'OpenAI', 'Codex', 'bin');
  if (!fs.existsSync(binRoot)) {
    return null;
  }
  const folders = fs
    .readdirSync(binRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .reverse();

  for (const folder of folders) {
    const candidate = path.join(binRoot, folder, 'codex.exe');
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function discoverCodexBinary(): string | null {
  const override = process.env['CODEX_BIN'];
  if (override && fs.existsSync(override)) {
    return override;
  }
  const fromPath = findExecutableOnPath(process.platform === 'win32' ? 'codex.exe' : 'codex');
  if (fromPath) {
    return fromPath;
  }
  const home = os.homedir();
  const localAppData = process.env['LOCALAPPDATA'] ?? path.join(home, 'AppData', 'Local');
  return (
    findBundledCodexInDesktopRoot(localAppData) ??
    findBundledCodexInExtensionRoot(path.join(home, '.vscode', 'extensions')) ??
    findBundledCodexInExtensionRoot(path.join(home, '.antigravity', 'extensions'))
  );
}

export function discoverAgyBinary(): string | null {
  const override = process.env['AGY_BIN'];
  if (override && fs.existsSync(override)) {
    return override;
  }
  const fromPath = findExecutableOnPath(process.platform === 'win32' ? 'agy.exe' : 'agy');
  if (fromPath) {
    return fromPath;
  }
  const home = os.homedir();
  const defaultWinPath = path.join(
    process.env['LOCALAPPDATA'] ?? path.join(home, 'AppData', 'Local'),
    'agy',
    'bin',
    'agy.exe',
  );
  if (fs.existsSync(defaultWinPath)) {
    return defaultWinPath;
  }
  const defaultPosixPath = path.join(home, '.local', 'bin', 'agy');
  return fs.existsSync(defaultPosixPath) ? defaultPosixPath : null;
}

export function discoverGeminiRootDir(): string {
  return path.join(os.homedir(), '.gemini');
}

export function discoverAntigravityBrainDir(): string | null {
  const candidate = path.join(discoverGeminiRootDir(), 'antigravity', 'brain');
  return fs.existsSync(candidate) ? candidate : null;
}

export function discoverAntigravityCliDir(): string | null {
  const candidate = path.join(discoverGeminiRootDir(), 'antigravity-cli');
  return fs.existsSync(candidate) ? candidate : null;
}
