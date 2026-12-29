import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { PROJECT_ROOT } from '../config.ts';

function escapePsSingleQuote(value: string): string {
  return value.replace(/'/g, "''");
}

export function pickNativeWindowsFolder(initialDir?: string): Promise<string | null> {
  if (process.platform !== 'win32') {
    return Promise.reject(
      new Error('Hộp thoại chọn thư mục gốc hiện chỉ hỗ trợ trực tiếp trên Windows.'),
    );
  }

  const fallbackDir = path.dirname(PROJECT_ROOT);
  const startDir =
    initialDir && fs.existsSync(initialDir) && fs.statSync(initialDir).isDirectory()
      ? initialDir
      : fallbackDir;

  const escapedDir = escapePsSingleQuote(startDir);
  const psScript = [
    'Add-Type -AssemblyName System.Windows.Forms',
    '[System.Windows.Forms.Application]::EnableVisualStyles()',
    '$owner = New-Object System.Windows.Forms.Form',
    '$owner.TopMost = $true',
    '$owner.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen',
    '$owner.Opacity = 0',
    '$owner.ShowInTaskbar = $false',
    '$owner.Show()',
    '$dlg = New-Object System.Windows.Forms.OpenFileDialog',
    "$dlg.Title = 'Chon thu muc Du an cho Agent Studio 3D'",
    '$dlg.ValidateNames = $false',
    '$dlg.CheckFileExists = $false',
    '$dlg.CheckPathExists = $true',
    "$dlg.FileName = 'Chon thu muc nay'",
    `$dlg.InitialDirectory = '${escapedDir}'`,
    '$res = $dlg.ShowDialog($owner)',
    '$owner.Close()',
    '$owner.Dispose()',
    "if ($res -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Write-Output ([System.IO.Path]::GetDirectoryName($dlg.FileName)) }",
  ].join('; ');

  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-Sta', '-Command', psScript], {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code !== 0 && !stdout.trim()) {
        reject(new Error(stderr.trim() || `Không thể mở hộp thoại chọn thư mục (exit ${code})`));
        return;
      }
      const selected = stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line.length > 0);
      resolve(selected ?? null);
    });
  });
}
