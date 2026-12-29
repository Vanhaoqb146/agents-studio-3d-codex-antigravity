# Architecture Design — Agent Studio 3D (Shared-Context & MCP Edition)

## 1. Tổng quan Kiến trúc Hệ thống

```mermaid
flowchart TB
    subgraph AgyApp["Antigravity Desktop App (Native Login & History)"]
        AgyAgent["Em (Antigravity Lead & UI)"]
    end

    subgraph McpBridge["packages/mcp-bridge (Stdio JSON-RPC 2.0 · Auto-Wake)"]
        Bridge["5 MCP Tools: open_project, publish_context, dispatch_codex, get_desk_status, interrupt_desk"]
    end

    subgraph WebUI["apps/web (127.0.0.1:5173 · React 19 + R3F + Zustand)"]
        Scene3D["3D Daylight Studio (3 Interactive Desks + Model/Lock Overlay)"]
        SplitView["Split Cockpit 50/50 (Live Antigravity Chat | Live Codex Logic & QA Chat)"]
    end

    subgraph Server["apps/server (127.0.0.1:4747 · Node 24 + Fastify + WS + node:sqlite)"]
        API["REST & WS Gateway (Localhost Origin Guard)"]
        Orch["StudioOrchestrator + TaskExecutionRunner + WorktreeReviewCoordinator"]
        Ctx["SharedContextService (3-Layer Capsule + ZoneLockGuard)"]
        Meta["ModelCatalogService (agy models + ~/.codex) & Native Histories"]
        AgyRun["AntigravityRuntimeAdapter (agy.exe stream-json + taskkill /T /F)"]
        CodexRun["CodexRuntimeAdapter (codex exec / resume + taskkill /T /F)"]
        WinDlg["Native Windows Folder Picker & VS Code/Explorer Launcher"]
    end

    AgyAgent <==>|"Stdio MCP"| Bridge
    Bridge <==>|"HTTP 127.0.0.1:4747 (Auto-Wake)"| API
    WebUI <==>|"WebSocket + REST"| API
    API --> Orch
    Orch --> Ctx
    Orch --> Meta
    Orch --> AgyRun
    Orch --> CodexRun
    API --> WinDlg
    AgyRun <==>|"stream-json stdio"| AgyExe["agy.exe v1.5.26 (Windows Cred Manager + ~/.gemini/antigravity/brain)"]
    CodexRun <==>|"JSONL stdio"| CodexExe["codex.exe (~/.codex/sessions & config.toml)"]
```

## 2. Cấu trúc Module & Trách nhiệm

```text
12.Van_Phong_Agents/
├── packages/
│   ├── shared/                      # Hợp đồng dữ liệu thuần (desk, context, task, events)
│   └── mcp-bridge/                  # MCP Stdio Server nhẹ, tự đánh thức apps/server
│       └── src/
│           ├── tools.mjs            # Định nghĩa & thực thi 5 công cụ MCP JSON-RPC 2.0
│           └── index.mjs            # Vòng lặp Stdio + Auto-Wake Orchestrator
├── scripts/
│   └── setup-mcp.mjs                # Cài đặt & sao lưu an toàn ~/.gemini/config/mcp_config.json + rule bảo vệ quota
├── apps/
│   ├── server/
│   │   └── src/
│   │       ├── domain/              # deskRegistry.ts (trạng thái 3 bàn, modelConfig, lockedPaths)
│   │       ├── application/         # studioOrchestrator.ts, taskRunner.ts, worktreeLifecycle.ts
│   │       ├── context/             # sharedContextService.ts (3-Layer Context Capsule, ZoneLockGuard, attachment saver)
│   │       ├── codex/               # modelCatalogService.ts (Codex + agy models), nativeHistoryService.ts
│   │       ├── adapters/            # antigravityAdapter.ts, antigravityStreamParser.ts, antigravityNativeHistory.ts, codexAdapter.ts, codexJsonlParser.ts
│   │       ├── git/                 # gitWorkspaceService.ts, pathNormalizer.ts, nativeFolderDialog.ts
│   │       ├── persistence/         # database.ts (node:sqlite + idempotent migration), studioRepository.ts
│   │       ├── process/             # processTree.ts (ngắt 2 tầng Windows), editorLauncher.ts
│   │       └── transport/           # httpRoutes.ts (Fastify + Zod), wsHub.ts
│   └── web/
│       └── src/
│           ├── state/               # studioStore.ts, apiClient.ts
│           ├── scene/               # StudioCanvas.tsx, RoomArchitecture3D.tsx, ModernDesk3D.tsx, SpecialistAvatar3D.tsx
│           └── components/          # TopCommandBar, SplitCockpitView, DeskWorkspaceColumn, DeskControlDrawer, CodexComposer, SharedContextDrawer, TaskEventFeed, DiffViewerPanel, TaskAssignModal, WorkspacePickerModal, BottomTaskDock
└── docs/
```

## 3. Ranh giới Tương thích & Bảo mật
- **CLI Flag Isolation (`antigravityAdapter.ts` & `codexAdapter.ts`)**:
  - `agy.exe` chạy `--input-format stream-json --output-format stream-json --mode accept-edits|plan`, đẩy JSON `{"event":"user","message":{"content":...}}` qua stdin; tự lược `--effort` khi slug model đã mang hậu tố `-(low|medium|high|xhigh|max)`; đính kèm đường dẫn ảnh dán `Ctrl+V` để agent dùng `read_file`.
  - `codex exec` nhận `-C`, `-s`, `-m`, `-c`, `-i`; còn `codex exec resume` chỉ nhận `-m`, `-c model_reasoning_effort=...`, `-c sandbox_mode=...`, `-i`, `<sessionId>`, `-` (không truyền `-C`/`-s` để tránh lỗi CLI).
- **Idempotent Database Migration (`database.ts`)**: Tự nâng cấp schema bảng `tasks` và `desk_settings`, tự ánh xạ lịch sử bàn cũ (`agy-architect`/`agy-ui-builder` -> `agy-lead`, `codex-reviewer` -> `codex-qa`) để không bao giờ mất dữ liệu cũ.
- **Non-Destructive MCP Setup (`scripts/setup-mcp.mjs`)**: Luôn tạo bản sao lưu `.bak` trước khi ghi và giữ nguyên toàn bộ các MCP Server có sẵn của người dùng.
