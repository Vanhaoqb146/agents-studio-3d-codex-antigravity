import fs from 'node:fs';
import path from 'node:path';

export const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.agent-studio',
  '.next',
  '.venv',
  'venv',
  '__pycache__',
  '.pytest_cache',
  'coverage',
]);

function summarizePackageJson(pkgPath: string, prefix = ''): string[] {
  const out: string[] = [];
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
      name?: string;
      workspaces?: string[];
      scripts?: Record<string, string>;
      dependencies?: Record<string, string>;
    };
    const label = prefix ? `${prefix} (` : '';
    const suffix = prefix ? ')' : '';
    out.push(
      `- Stack: ${label}Node.js / TypeScript — ${pkg.name ?? path.basename(path.dirname(pkgPath))}${suffix}`,
    );
    if (pkg.workspaces?.length) {
      out.push(`- Workspaces: ${pkg.workspaces.join(', ')}`);
    }
    const scriptNames = Object.keys(pkg.scripts ?? {}).slice(0, 8);
    if (scriptNames.length > 0) {
      out.push(`- Scripts${prefix ? ` (${prefix})` : ''}: ${scriptNames.join(', ')}`);
    }
    const deps = Object.keys(pkg.dependencies ?? {}).slice(0, 10);
    if (deps.length > 0) {
      out.push(`- Key deps${prefix ? ` (${prefix})` : ''}: ${deps.join(', ')}`);
    }
  } catch {
    // Ignore malformed package.json
  }
  return out;
}

export function listVisibleTopEntries(workspacePath: string): fs.Dirent[] {
  try {
    return fs
      .readdirSync(workspacePath, { withFileTypes: true })
      .filter((e) => !SKIP_DIRS.has(e.name) && !e.name.startsWith('.'))
      .sort(
        (a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name),
      );
  } catch {
    return [];
  }
}

export function generateAutoProjectMap(workspacePath: string): string {
  const lines: string[] = [`# Project Map — ${path.basename(workspacePath)}`];

  const rootPkg = path.join(workspacePath, 'package.json');
  const stacksFound: string[] = [];
  if (fs.existsSync(rootPkg)) {
    stacksFound.push(...summarizePackageJson(rootPkg));
  }
  if (fs.existsSync(path.join(workspacePath, 'pyproject.toml'))) {
    stacksFound.push('- Stack: Python (pyproject.toml)');
  } else if (fs.existsSync(path.join(workspacePath, 'requirements.txt'))) {
    stacksFound.push('- Stack: Python (requirements.txt)');
  }
  if (
    fs.existsSync(path.join(workspacePath, 'docker-compose.yml')) ||
    fs.existsSync(path.join(workspacePath, 'docker-compose.yaml')) ||
    fs.existsSync(path.join(workspacePath, 'Dockerfile'))
  ) {
    stacksFound.push('- Infra: Docker');
  }

  const topEntries = listVisibleTopEntries(workspacePath);

  if (stacksFound.length === 0) {
    for (const entry of topEntries) {
      if (!entry.isDirectory()) {
        continue;
      }
      const subPkg = path.join(workspacePath, entry.name, 'package.json');
      const subPy = path.join(workspacePath, entry.name, 'pyproject.toml');
      const subReq = path.join(workspacePath, entry.name, 'requirements.txt');
      if (fs.existsSync(subPkg)) {
        stacksFound.push(...summarizePackageJson(subPkg, `${entry.name}/`).slice(0, 2));
      } else if (fs.existsSync(subPy) || fs.existsSync(subReq)) {
        stacksFound.push(`- Stack: ${entry.name}/ (Python)`);
      }
    }
  }

  lines.push(...stacksFound.slice(0, 8));
  lines.push('\n## Structure (depth 2)');

  const shownTop = topEntries.slice(0, 18);
  if (shownTop.length === 0) {
    lines.push('- (Thư mục dự án đang trống — sẽ tự quét lại khi có file mới)');
  } else {
    for (const entry of shownTop) {
      if (entry.isDirectory()) {
        lines.push(`- ${entry.name}/`);
        try {
          const children = fs
            .readdirSync(path.join(workspacePath, entry.name), { withFileTypes: true })
            .filter((c) => !SKIP_DIRS.has(c.name) && !c.name.startsWith('.'))
            .sort(
              (a, b) =>
                Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name),
            )
            .slice(0, 10)
            .map((c) => (c.isDirectory() ? `${c.name}/` : c.name));
          if (children.length > 0) {
            lines.push(`  - ${children.join(', ')}`);
          }
        } catch {
          // Skip unreadable subdirectory
        }
      } else {
        lines.push(`- ${entry.name}`);
      }
    }
  }

  return `${lines.slice(0, 55).join('\n')}\n`;
}

export function isProjectMapEmptyOrStale(
  workspacePath: string,
  mapFilePath: string,
  existingMapContent: string,
): boolean {
  const trimmed = existingMapContent.trim();
  if (!trimmed) {
    return true;
  }

  const visibleEntries = listVisibleTopEntries(workspacePath);
  if (visibleEntries.length === 0) {
    return false;
  }

  const structureIdx = trimmed.indexOf('## Structure');
  if (structureIdx >= 0) {
    const afterHeading = trimmed
      .slice(structureIdx)
      .split(/\r?\n/)
      .slice(1)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith('- (Thư mục dự án đang trống'));
    if (afterHeading.length === 0) {
      return true;
    }
  }

  try {
    const rootStat = fs.statSync(workspacePath);
    const mapStat = fs.statSync(mapFilePath);
    if (rootStat.mtimeMs > mapStat.mtimeMs + 1000) {
      return true;
    }
  } catch {
    // Ignore stat errors
  }

  return false;
}
