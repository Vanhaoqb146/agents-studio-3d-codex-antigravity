export type EngineId = 'antigravity' | 'codex';

export type DeskId = 'agy-lead' | 'codex-logic' | 'codex-qa';

export const DESK_VISUAL_STATES = [
  'idle',
  'thinking',
  'reading',
  'editing',
  'running_cmd',
  'waiting_approval',
  'interrupted',
  'done',
  'error',
] as const;

export type DeskVisualState = (typeof DESK_VISUAL_STATES)[number];

export type IsolationMode = 'shared-lock' | 'worktree' | 'direct-readonly';

export type ReasoningEffort = 'low' | 'medium' | 'high' | 'xhigh';

export interface ModelOption {
  readonly slug: string;
  readonly displayName: string;
  readonly engine: EngineId;
}

export interface DeskModelConfig {
  readonly model: string | null;
  readonly effort: ReasoningEffort;
}

export interface UpdateDeskModelPayload {
  readonly model: string | null;
  readonly effort: ReasoningEffort;
}

export interface DeskCoordinates3D {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rotationY: number;
}

export interface DeskDefinition {
  readonly id: DeskId;
  readonly title: string;
  readonly roleSubtitle: string;
  readonly engine: EngineId;
  readonly defaultIsolation: IsolationMode;
  readonly accentHex: string;
  readonly badgeLabel: string;
  readonly specialtySummary: string;
  readonly systemRolePrompt: string;
  readonly coordinates: DeskCoordinates3D;
}

export interface DeskLiveState {
  readonly workspaceId?: string;
  readonly definition: DeskDefinition;
  readonly visualState: DeskVisualState;
  readonly activeTaskId: string | null;
  readonly headline: string;
  readonly detail: string;
  readonly modelConfig: DeskModelConfig;
  readonly lockedPaths: readonly string[];
  readonly updatedAt: string;
}

export const DEFAULT_DESK_DEFINITIONS: readonly DeskDefinition[] = [
  {
    id: 'agy-lead',
    title: 'Antigravity Lead & UI',
    roleSubtitle: 'Kiến trúc · Giao diện · Điều phối',
    engine: 'antigravity',
    defaultIsolation: 'shared-lock',
    accentHex: '#0284c7',
    badgeLabel: 'ANTIGRAVITY',
    specialtySummary:
      'Trực tiếp thiết kế kiến trúc & UI/UX qua Antigravity CLI (dùng chung tài khoản & lịch sử App), giữ Ngữ cảnh Chung và điều phối song song với Codex.',
    systemRolePrompt:
      'Bạn đang ngồi ghế Antigravity Lead & UI trong Văn Phòng Agents. Hãy giữ kiến trúc sạch, UI sắc nét, cập nhật hợp đồng chung và khóa vùng file đang sửa.',
    coordinates: { x: -4.6, y: 0, z: -0.95, rotationY: 0.78 },
  },
  {
    id: 'codex-logic',
    title: 'Codex Core & Backend',
    roleSubtitle: 'Logic · API · Database · Test',
    engine: 'codex',
    defaultIsolation: 'shared-lock',
    accentHex: '#059669',
    badgeLabel: 'CODEX',
    specialtySummary:
      'Chuyên nhận gói ngữ cảnh từ Antigravity sang để xử lý nghiệp vụ phức tạp, API/Database, tối ưu hiệu năng, refactor sâu và viết Unit Test song song.',
    systemRolePrompt:
      'You are the Codex Core & Backend Engineer in Agent Studio. Focus strictly on correctness, clean domain boundaries, edge-case handling, type safety, performance, and behavior-focused tests. Respect all LOCKED FILE ZONES owned by Antigravity Lead & UI.',
    coordinates: { x: 4.6, y: 0, z: -0.95, rotationY: -0.78 },
  },
  {
    id: 'codex-qa',
    title: 'Codex QA & Integration',
    roleSubtitle: 'Soi khớp nối UI × Logic · Bảo mật',
    engine: 'codex',
    defaultIsolation: 'direct-readonly',
    accentHex: '#d97706',
    badgeLabel: 'CODEX QA',
    specialtySummary:
      'Thanh tra độc lập: soi khớp nối giữa phần UI của Antigravity và phần Logic của Codex, chạy typecheck/test, bắt lỗi logic, race condition và bảo mật.',
    systemRolePrompt:
      'You are the independent Codex QA & Integration Verifier in Agent Studio. Audit changes critically for UI-to-Backend contract mismatches, correctness bugs, regressions, security issues, missing tests, and modularity violations. Report concrete findings ordered by severity with file locations and exact fixes.',
    coordinates: { x: 0.0, y: 0, z: 3.05, rotationY: Math.PI },
  },
] as const;
