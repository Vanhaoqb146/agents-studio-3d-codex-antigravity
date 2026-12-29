import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(currentDir, '..');
export const MCP_BRIDGE_ENTRY = path.join(PROJECT_ROOT, 'packages', 'mcp-bridge', 'src', 'index.mjs');

const GLOBAL_RULE_CONTENT = `# Agent Studio 3D — Antigravity × Codex Office Protocol

You have access to the \`agent-studio-office\` MCP server connecting you to the user's local **Agent Studio 3D** (\`http://127.0.0.1:5173\`) and local **Codex** specialist desks (\`codex-logic\` and \`codex-qa\`).

## Orchestration Modes & Quota Rules
1. **When \`[CHẾ ĐỘ TRƯỞNG NHÓM TỰ ĐIỀU PHỐI — ĐANG BẬT]\` is active (or when the user asks you to use the Office / Codex)**:
   - Act as an **Autonomous Tech Lead**:
     - **Simple / Single-Zone Tasks** (Q&A, minor 1-2 file UI tweaks, quick exports): Execute directly yourself without spawning Codex.
     - **Multi-Zone / Deep-Logic Tasks** (UI + Backend/API/DB/Tests/Algorithms, or complex refactors): Autonomously orchestrate in parallel without waiting to ask:
       1. Call \`office_publish_context\` with crisp \`apiContracts\` and \`lockedPaths\` (locking the UI files you own so Codex never collides with your edits).
       2. Call \`office_dispatch_codex\` (\`deskId: "codex-logic"\`) to start Backend/Logic/Tests immediately in parallel while you code the UI/Architecture.
       3. Once your own files are complete, call \`office_wait_for_desk\` (\`deskId: "codex-logic"\`, \`includeDiff: true\`) to passively wait (zero token polling) and collect Codex's output & diff, then verify integration.
       4. For substantial multi-file features, you may dispatch \`codex-qa\` (\`effort: "medium"\`) naming the exact modified files and call \`office_wait_for_desk\` to verify before delivering the unified report.
2. **When \`[CHẾ ĐỘ ĐƠN LẺ — TẮT TỰ ĐIỀU PHỐI]\` is active (or in casual Desktop App chats where the Office was not requested)**:
   - Do NOT call \`office_dispatch_codex\` autonomously unless the user asks or approves a proposed split.
3. **Respect user interrupts**: If the user asks you to stop Codex, call \`office_interrupt_desk\` immediately.
`;

export function mergeAntigravityMcpConfig(configFilePath, bridgeEntryPath = MCP_BRIDGE_ENTRY) {
  fs.mkdirSync(path.dirname(configFilePath), { recursive: true });

  let existing = {};
  if (fs.existsSync(configFilePath)) {
    const raw = fs.readFileSync(configFilePath, 'utf8');
    fs.writeFileSync(`${configFilePath}.bak`, raw, 'utf8');
    existing = JSON.parse(raw);
    if (!existing || typeof existing !== 'object' || Array.isArray(existing)) {
      throw new Error(`Invalid JSON root in ${configFilePath}`);
    }
  }

  const prevServers =
    existing.mcpServers && typeof existing.mcpServers === 'object' ? existing.mcpServers : {};

  const updated = {
    ...existing,
    mcpServers: {
      ...prevServers,
      'agent-studio-office': {
        command: process.execPath,
        args: [bridgeEntryPath],
      },
    },
  };

  fs.writeFileSync(configFilePath, `${JSON.stringify(updated, null, 2)}\n`, 'utf8');
  return updated;
}

export function writeAntigravityOfficeRule(ruleFilePath) {
  fs.mkdirSync(path.dirname(ruleFilePath), { recursive: true });
  fs.writeFileSync(ruleFilePath, GLOBAL_RULE_CONTENT, 'utf8');
}

export function mergeCodexTomlMcpConfig(tomlFilePath, bridgeEntryPath = MCP_BRIDGE_ENTRY) {
  if (!fs.existsSync(tomlFilePath)) {
    throw new Error(`Không tìm thấy file cấu hình Codex tại ${tomlFilePath}`);
  }
  const raw = fs.readFileSync(tomlFilePath, 'utf8');
  fs.writeFileSync(`${tomlFilePath}.bak`, raw, 'utf8');

  if (raw.includes('[mcp_servers.agent_studio_office]')) {
    return false;
  }

  const escapedCmd = process.execPath.replace(/\\/g, '\\\\');
  const escapedArg = bridgeEntryPath.replace(/\\/g, '\\\\');
  const block = [
    '',
    '[mcp_servers.agent_studio_office]',
    `command = "${escapedCmd}"`,
    `args = ["${escapedArg}"]`,
    'type = "stdio"',
    '',
  ].join('\n');

  fs.writeFileSync(tomlFilePath, `${raw.trimEnd()}\n${block}`, 'utf8');
  return true;
}

function runCli() {
  const home = os.homedir();
  const mcpConfigPath = path.join(home, '.gemini', 'config', 'mcp_config.json');
  const ruleFilePath = path.join(home, '.gemini', 'config', 'rules', 'agent-studio-office.md');
  const withCodex = process.argv.includes('--with-codex');

  const merged = mergeAntigravityMcpConfig(mcpConfigPath);
  writeAntigravityOfficeRule(ruleFilePath);

  console.log('[setup-mcp] Updated Antigravity MCP config:', mcpConfigPath);
  console.log('[setup-mcp] Preserved MCP servers:', Object.keys(merged.mcpServers).join(', '));
  console.log('[setup-mcp] Installed global office rule:', ruleFilePath);

  if (withCodex) {
    const codexToml = path.join(home, '.codex', 'config.toml');
    const added = mergeCodexTomlMcpConfig(codexToml);
    console.log(
      added
        ? `[setup-mcp] Added [mcp_servers.agent_studio_office] to ${codexToml}`
        : `[setup-mcp] [mcp_servers.agent_studio_office] already exists in ${codexToml}`,
    );
  }
}

const isDirectEntry =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectEntry) {
  runCli();
}
