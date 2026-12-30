import type {
  DeskId,
  DeskLiveState,
  DeskVisualState,
  ModelOption,
  ReasoningEffort,
} from './desk.ts';
import type { NativeCodexSessionItem, SharedContextSnapshot } from './context.ts';
import type { TaskRecord, WorkspaceRecord } from './task.ts';

export type AgentActivityKind =
  | 'status'
  | 'thought'
  | 'read'
  | 'edit'
  | 'command'
  | 'message'
  | 'error'
  | 'system';

export interface TaskEventRecord {
  readonly id: number;
  readonly taskId: string;
  readonly deskId: DeskId;
  readonly kind: AgentActivityKind;
  readonly visualState: DeskVisualState;
  readonly summary: string;
  readonly detail: string | null;
  readonly createdAt: string;
}

export interface BinaryHealthStatus {
  readonly available: boolean;
  readonly binaryPath: string | null;
  readonly version: string | null;
  readonly authenticated: boolean;
  readonly note: string;
}

export interface RuntimeHealthReport {
  readonly checkedAt: string;
  readonly git: BinaryHealthStatus;
  readonly codex: BinaryHealthStatus;
  readonly antigravityCli: BinaryHealthStatus;
  readonly antigravityAppBridge: {
    readonly available: boolean;
    readonly brainPath: string | null;
    readonly activeTranscriptCount: number;
    readonly note: string;
  };
}

export interface AntigravityLiveSessionPulse {
  readonly conversationId: string;
  readonly lastStepType: string;
  readonly summary: string;
  readonly updatedAt: string;
}

export interface ModelCatalogInfo {
  readonly defaultCodexModel: string | null;
  readonly defaultCodexEffort: ReasoningEffort;
  readonly codexModels: readonly ModelOption[];
  readonly defaultAgyModel: string | null;
  readonly defaultAgyEffort: ReasoningEffort;
  readonly agyModels: readonly ModelOption[];
}

export interface UsageBucket {
  readonly id: string;
  readonly label: string;
  readonly window: '5h' | 'weekly' | 'credits' | 'other';
  readonly remainingPercent: number;
  readonly usedPercent: number;
  readonly resetAt: string | null;
  readonly description?: string;
}

export interface UsageGroup {
  readonly name: string;
  readonly description?: string;
  readonly buckets: readonly UsageBucket[];
}

export interface AntigravityQuotaSummary {
  readonly available: boolean;
  readonly planSummary: string | null;
  readonly groups: readonly UsageGroup[];
  readonly error?: string;
}

export interface CodexQuotaSummary {
  readonly available: boolean;
  readonly planType: string | null;
  readonly primaryRemainingPercent: number | null;
  readonly primaryWindowMinutes: number | null;
  readonly primaryResetAt: string | null;
  readonly secondaryRemainingPercent: number | null;
  readonly secondaryWindowMinutes: number | null;
  readonly secondaryResetAt: string | null;
  readonly lastContextUsedTokens: number | null;
  readonly contextWindowTokens: number | null;
  readonly lastSampledAt: string | null;
  readonly sourceSessionId: string | null;
  readonly staleAfterReset: boolean;
  readonly error?: string;
}

export interface QuotaUsageSnapshot {
  readonly checkedAt: string;
  readonly antigravity: AntigravityQuotaSummary;
  readonly codex: CodexQuotaSummary;
}

export interface StudioSnapshot {
  readonly activeWorkspace: WorkspaceRecord | null;
  readonly workspaces: readonly WorkspaceRecord[];
  readonly desks: readonly DeskLiveState[];
  readonly runningDesksByWorkspace?: Readonly<Record<string, readonly DeskId[]>>;
  readonly tasks: readonly TaskRecord[];
  readonly runtimeHealth: RuntimeHealthReport;
  readonly liveAppPulses: readonly AntigravityLiveSessionPulse[];
  readonly modelCatalog: ModelCatalogInfo;
  readonly quotaUsage?: QuotaUsageSnapshot;
  readonly sharedContext: SharedContextSnapshot | null;
  readonly nativeCodexSessions: readonly NativeCodexSessionItem[];
  readonly nativeAgySessions: readonly NativeCodexSessionItem[];
}

export type ServerWsMessage =
  | { readonly type: 'snapshot'; readonly payload: StudioSnapshot }
  | { readonly type: 'desk.updated'; readonly payload: DeskLiveState }
  | { readonly type: 'task.updated'; readonly payload: TaskRecord }
  | { readonly type: 'task.event'; readonly payload: TaskEventRecord }
  | { readonly type: 'health.updated'; readonly payload: RuntimeHealthReport }
  | { readonly type: 'usage.updated'; readonly payload: QuotaUsageSnapshot }
  | {
      readonly type: 'app.pulses';
      readonly payload: readonly AntigravityLiveSessionPulse[];
    }
  | { readonly type: 'context.updated'; readonly payload: SharedContextSnapshot }
  | {
      readonly type: 'zone.conflict';
      readonly payload: {
        readonly taskId: string;
        readonly deskId: DeskId;
        readonly filePath: string;
        readonly ownerDeskId: DeskId;
      };
    };
