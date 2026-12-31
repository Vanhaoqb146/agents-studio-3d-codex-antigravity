import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(currentDir, '..');
const PORT = Number(process.env.AGENT_STUDIO_PORT ?? 4747);
const STUDIO_URL = `http://127.0.0.1:${PORT}`;
const DIST_INDEX = path.join(PROJECT_ROOT, 'apps', 'web', 'dist', 'index.html');

async function isServerAlive() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1200);
  try {
    const res = await fetch(`${STUDIO_URL}/api/snapshot`, { signal: controller.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function openStandaloneWindow() {
  const browserCandidates = [
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env['LocalAppData'] || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ];

  const foundBrowser = browserCandidates.find((p) => p && fs.existsSync(p));
  if (foundBrowser) {
    const appProc = spawn(foundBrowser, [`--app=${STUDIO_URL}`], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    });
    appProc.unref();
    return path.basename(foundBrowser);
  }

  const fallback = spawn('cmd.exe', ['/c', 'start', '', STUDIO_URL], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  fallback.unref();
  return 'default-browser';
}

async function main() {
  if (!fs.existsSync(DIST_INDEX)) {
    console.log('[Agent Studio 3D] Chưa thấy bản build web — đang tự động build...');
    const buildRes = spawnSync('npm.cmd', ['run', 'build'], {
      cwd: PROJECT_ROOT,
      stdio: 'inherit',
      shell: false,
    });
    if (buildRes.status !== 0) {
      process.exit(buildRes.status ?? 1);
    }
  }

  const alreadyRunning = await isServerAlive();
  if (alreadyRunning) {
    console.log(`[Agent Studio 3D] Server đã chạy sẵn tại ${STUDIO_URL} — đang mở cửa sổ ứng dụng...`);
    openStandaloneWindow();
    return;
  }

  const tsxCli = path.join(PROJECT_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const serverEntry = path.join(PROJECT_ROOT, 'apps', 'server', 'src', 'index.ts');

  const serverProc = spawn(process.execPath, [tsxCli, serverEntry], {
    cwd: PROJECT_ROOT,
    stdio: 'inherit',
    windowsHide: false,
  });

  let serverExited = false;
  serverProc.on('exit', (code) => {
    serverExited = true;
    process.exit(code ?? 0);
  });

  const deadline = Date.now() + 45_000;
  let ready = false;
  while (Date.now() < deadline && !serverExited) {
    await new Promise((r) => setTimeout(r, 250));
    if (await isServerAlive()) {
      ready = true;
      break;
    }
  }

  if (ready) {
    const launchedWith = openStandaloneWindow();
    console.log(`[Agent Studio 3D] Đã mở cửa sổ ứng dụng (${launchedWith}) tại ${STUDIO_URL}`);
    console.log('[Agent Studio 3D] Đóng cửa sổ dòng lệnh này nếu bạn muốn tắt hẳn server.');
  } else if (!serverExited) {
    console.error(`[Agent Studio 3D] Server phản hồi chậm hơn 45s tại ${STUDIO_URL}.`);
  }

  const forwardSignal = (sig) => {
    try {
      serverProc.kill(sig);
    } catch {
      // Ignore exit race
    }
  };
  process.on('SIGINT', () => forwardSignal('SIGINT'));
  process.on('SIGTERM', () => forwardSignal('SIGTERM'));
}

void main();
