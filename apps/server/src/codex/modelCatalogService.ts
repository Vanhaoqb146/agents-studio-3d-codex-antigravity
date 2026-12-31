import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import type { ModelCatalogInfo, ModelOption, ReasoningEffort } from '@agent-studio/shared';
import { discoverAgyBinary } from '../config.ts';

const execFileAsync = promisify(execFile);

const FALLBACK_CODEX_MODELS: readonly ModelOption[] = [
  { slug: 'gpt-6.1-sol', displayName: 'GPT-6.1-Sol', engine: 'codex' },
  { slug: 'gpt-6.1-terra', displayName: 'GPT-6.1 Terra', engine: 'codex' },
  { slug: 'codex-auto-review', displayName: 'Codex Auto Review', engine: 'codex' },
];

const FALLBACK_AGY_MODELS: readonly ModelOption[] = [
  { slug: '', displayName: 'Mặc định theo tài khoản App', engine: 'antigravity' },
  { slug: 'gemini-4-neon-high', displayName: 'Gemini Neon (High)', engine: 'antigravity' },
  { slug: 'gemini-4-neon-xhigh', displayName: 'Gemini Neon (XHigh)', engine: 'antigravity' },
  { slug: 'gemini-4-neon-medium', displayName: 'Gemini Neon (Medium)', engine: 'antigravity' },
  { slug: 'gemini-4-neon-low', displayName: 'Gemini Neon (Low)', engine: 'antigravity' },
  { slug: 'gemini-4-carbon-high', displayName: 'Gemini Carbon (High)', engine: 'antigravity' },
  { slug: 'gemini-4-carbon-medium', displayName: 'Gemini Carbon (Medium)', engine: 'antigravity' },
  { slug: 'gemini-4-carbon-low', displayName: 'Gemini Carbon (Low)', engine: 'antigravity' },
  { slug: 'gemini-helium-high', displayName: 'Gemini Helium (High)', engine: 'antigravity' },
  { slug: 'gemini-helium-xhigh', displayName: 'Gemini Helium (XHigh)', engine: 'antigravity' },
  { slug: 'gemini-helium-medium', displayName: 'Gemini Helium (Medium)', engine: 'antigravity' },
  { slug: 'gemini-helium-low', displayName: 'Gemini Helium (Low)', engine: 'antigravity' },
  { slug: 'gemini-4-hydrogen-high', displayName: 'Gemini Hydrogen (High)', engine: 'antigravity' },
  { slug: 'gemini-4-hydrogen-xhigh', displayName: 'Gemini Hydrogen (XHigh)', engine: 'antigravity' },
  { slug: 'gemini-4-hydrogen-medium', displayName: 'Gemini Hydrogen (Medium)', engine: 'antigravity' },
  { slug: 'gemini-4-hydrogen-low', displayName: 'Gemini Hydrogen (Low)', engine: 'antigravity' },
  { slug: 'gemini-pro-orchestrator-neon', displayName: 'Orchestrator (Neon)', engine: 'antigravity' },
  { slug: 'gemini-pro-orchestrator', displayName: 'Orchestrator (Carbon)', engine: 'antigravity' },
  { slug: 'claude-opus-5-5-high', displayName: 'Claude Opus 5.5 (High)', engine: 'antigravity' },
  { slug: 'claude-opus-5-5-medium', displayName: 'Claude Opus 5.5 (Medium)', engine: 'antigravity' },
  { slug: 'claude-opus-5-5-low', displayName: 'Claude Opus 5.5 (Low)', engine: 'antigravity' },
  { slug: 'claude-sonnet-5-5-high', displayName: 'Claude Sonnet 5.5 (High)', engine: 'antigravity' },
  { slug: 'claude-sonnet-5-5-medium', displayName: 'Claude Sonnet 5.5 (Medium)', engine: 'antigravity' },
  { slug: 'claude-sonnet-5-5-low', displayName: 'Claude Sonnet 5.5 (Low)', engine: 'antigravity' },
];

const VALID_EFFORTS = new Set<ReasoningEffort>(['low', 'medium', 'high', 'xhigh']);

function parseCodexTomlDefaults(configPath: string): {
  defaultModel: string | null;
  defaultEffort: ReasoningEffort;
} {
  if (!fs.existsSync(configPath)) {
    return { defaultModel: null, defaultEffort: 'high' };
  }
  try {
    const raw = fs.readFileSync(configPath, 'utf8');
    const topLines: string[] = [];
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed.startsWith('[')) {
        break;
      }
      topLines.push(trimmed);
    }

    let defaultModel: string | null = null;
    let defaultEffort: ReasoningEffort = 'high';

    for (const line of topLines) {
      const modelMatch = /^model\s*=\s*["']([^"']+)["']/.exec(line);
      if (modelMatch?.[1]) {
        defaultModel = modelMatch[1];
      }
      const effortMatch = /^model_reasoning_effort\s*=\s*["']([^"']+)["']/.exec(line);
      if (effortMatch?.[1] && VALID_EFFORTS.has(effortMatch[1] as ReasoningEffort)) {
        defaultEffort = effortMatch[1] as ReasoningEffort;
      }
    }

    return { defaultModel, defaultEffort };
  } catch {
    return { defaultModel: null, defaultEffort: 'high' };
  }
}

function parseCodexModelsCache(cachePath: string): ModelOption[] {
  if (!fs.existsSync(cachePath)) {
    return [...FALLBACK_CODEX_MODELS];
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(cachePath, 'utf8')) as {
      models?: Array<{ slug?: string; display_name?: string }>;
    };
    const items = (parsed.models ?? [])
      .filter((m): m is { slug: string; display_name?: string } => Boolean(m.slug))
      .map(
        (m): ModelOption => ({
          slug: m.slug,
          displayName: m.display_name?.trim() || m.slug,
          engine: 'codex',
        }),
      );
    return items.length > 0 ? items : [...FALLBACK_CODEX_MODELS];
  } catch {
    return [...FALLBACK_CODEX_MODELS];
  }
}

export function parseAgyModelsTsv(stdout: string): ModelOption[] {
  const models: ModelOption[] = [
    { slug: '', displayName: 'Mặc định theo tài khoản App', engine: 'antigravity' },
  ];
  const seen = new Set<string>(['']);

  for (const line of stdout.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || !trimmed.includes('\t')) {
      continue;
    }
    const [rawSlug, rawLabel] = trimmed.split('\t');
    const slug = rawSlug?.trim();
    const displayName = rawLabel?.trim();
    if (slug && displayName && !seen.has(slug)) {
      seen.add(slug);
      models.push({ slug, displayName, engine: 'antigravity' });
    }
  }
  return models.length > 1 ? models : [...FALLBACK_AGY_MODELS];
}

function discoverLiveAgyModels(): ModelOption[] {
  const agyBin = discoverAgyBinary();
  if (!agyBin) {
    return [...FALLBACK_AGY_MODELS];
  }
  try {
    const out = execFileSync(agyBin, ['models'], {
      encoding: 'utf8',
      timeout: 10_000,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return parseAgyModelsTsv(out);
  } catch {
    return [...FALLBACK_AGY_MODELS];
  }
}

export async function discoverLiveAgyModelsAsync(): Promise<ModelOption[]> {
  const agyBin = discoverAgyBinary();
  if (!agyBin) {
    return [...FALLBACK_AGY_MODELS];
  }
  try {
    const { stdout } = await execFileAsync(agyBin, ['models'], {
      encoding: 'utf8',
      timeout: 10_000,
      windowsHide: true,
    });
    return parseAgyModelsTsv(stdout);
  } catch {
    return [...FALLBACK_AGY_MODELS];
  }
}

export function readLocalModelCatalog(
  codexHomeDir?: string,
  options?: { skipLiveAgyProbe?: boolean },
): ModelCatalogInfo {
  const codexDir = codexHomeDir ?? path.join(os.homedir(), '.codex');
  const { defaultModel, defaultEffort } = parseCodexTomlDefaults(path.join(codexDir, 'config.toml'));
  const codexModels = parseCodexModelsCache(path.join(codexDir, 'models_cache.json'));
  const agyModels = options?.skipLiveAgyProbe ? [...FALLBACK_AGY_MODELS] : discoverLiveAgyModels();

  return {
    defaultCodexModel: defaultModel ?? codexModels[0]?.slug ?? 'gpt-6.1-sol',
    defaultCodexEffort: defaultEffort,
    codexModels,
    defaultAgyModel: null,
    defaultAgyEffort: 'high',
    agyModels,
  };
}
