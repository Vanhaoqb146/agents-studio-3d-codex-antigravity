import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(currentDir, '..');
const ICON_PATH = path.join(PROJECT_ROOT, 'assets', 'agent-studio.ico');
const LAUNCHER_CMD = path.join(PROJECT_ROOT, 'start-studio.cmd');

const psScript = `
$desktopDir = [Environment]::GetFolderPath('Desktop')
$shortcutPath = Join-Path $desktopDir 'Agent Studio 3D.lnk'
$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut($shortcutPath)
$Shortcut.TargetPath = $env:STUDIO_TARGET_CMD
$Shortcut.WorkingDirectory = $env:STUDIO_WORK_DIR
$Shortcut.IconLocation = "$env:STUDIO_ICON_PATH,0"
$Shortcut.Description = 'Agent Studio 3D - Antigravity & Codex Command Center'
$Shortcut.Save()
Write-Output "[shortcut] Created Desktop shortcut with logo icon: $shortcutPath"
`;

execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript], {
  stdio: 'inherit',
  windowsHide: true,
  env: {
    ...process.env,
    STUDIO_TARGET_CMD: LAUNCHER_CMD,
    STUDIO_WORK_DIR: PROJECT_ROOT,
    STUDIO_ICON_PATH: ICON_PATH,
  },
});
