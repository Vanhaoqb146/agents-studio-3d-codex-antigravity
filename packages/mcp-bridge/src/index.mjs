import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { handleMcpJsonRpc } from './tools.mjs';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(currentDir, '../../..');
const SERVER_PORT = Number(process.env.AGENT_STUDIO_PORT ?? 4747);
const BASE_URL = `http://127.0.0.1:${SERVER_PORT}`;
const HAS_BUILT_WEB = fs.existsSync(path.join(PROJECT_ROOT, 'apps', 'web', 'dist', 'index.html'));
const WEB_URL = HAS_BUILT_WEB ? BASE_URL : 'http://127.0.0.1:5173';

async function isServerAlive() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1200);
  try {
    const res = await fetch(`${BASE_URL}/api/snapshot`, { signal: controller.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function ensureServerAwake() {
  if (await isServerAlive()) {
    return;
  }

  const tsxPreflight = path.join(PROJECT_ROOT, 'node_modules', 'tsx', 'dist', 'preflight.cjs');
  const tsxLoader = path.join(PROJECT_ROOT, 'node_modules', 'tsx', 'dist', 'loader.mjs');
  const tsxCli = path.join(PROJECT_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const serverEntry = path.join(PROJECT_ROOT, 'apps', 'server', 'src', 'index.ts');
  if ((!fs.existsSync(tsxPreflight) && !fs.existsSync(tsxCli)) || !fs.existsSync(serverEntry)) {
    throw new Error(
      `Không tìm thấy server Agent Studio tại ${serverEntry}. Hãy chạy "npm.cmd install" trước.`,
    );
  }

  const serverArgs =
    fs.existsSync(tsxPreflight) && fs.existsSync(tsxLoader)
      ? ['--require', tsxPreflight, '--import', pathToFileURL(tsxLoader).href, serverEntry]
      : [tsxCli, serverEntry];

  process.stderr.write('[agent-studio-mcp] Auto-waking Local Orchestrator server on 127.0.0.1:4747...\n');
  const child = spawn(process.execPath, serverArgs, {
    cwd: PROJECT_ROOT,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();

  const deadline = Date.now() + 6500;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 300));
    if (await isServerAlive()) {
      return;
    }
  }

  throw new Error(
    `Đã tự khởi động ngầm Server nhưng chưa phản hồi tại ${BASE_URL}. Hãy kiểm tra bằng start-studio.cmd.`,
  );
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) {
    return;
  }
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    process.stderr.write(`[agent-studio-mcp] Invalid JSON input: ${String(err)}\n`);
    return;
  }

  void handleMcpJsonRpc(parsed, {
    baseUrl: BASE_URL,
    webUrl: WEB_URL,
    ensureAwake: ensureServerAwake,
  })
    .then((response) => {
      if (response) {
        process.stdout.write(`${JSON.stringify(response)}\n`);
      }
    })
    .catch((err) => {
      process.stderr.write(`[agent-studio-mcp] Unhandled RPC error: ${String(err)}\n`);
      if (parsed.id !== undefined) {
        process.stdout.write(
          `${JSON.stringify({
            jsonrpc: '2.0',
            id: parsed.id,
            error: { code: -32603, message: err instanceof Error ? err.message : String(err) },
          })}\n`,
        );
      }
    });
});
