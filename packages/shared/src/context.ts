import type { DeskId, DeskVisualState } from './desk.ts';

export interface HandoffEntry {
  readonly id: string;
  readonly fromDeskId: DeskId;
  readonly summary: string;
  readonly apiContracts: string;
  readonly touchedFiles: readonly string[];
  readonly lockedPaths: readonly string[];
  readonly createdAt: string;
}

export interface SharedContextStats {
  readonly capsuleChars: number;
  readonly capsuleBudget: number;
  readonly estimatedTokens: number;
  readonly contractsChars: number;
  readonly contractsBudget: number;
  readonly contractsTruncated: boolean;
  readonly mapAutoManaged: boolean;
}

export interface SharedContextSnapshot {
  readonly workspacePath: string;
  readonly projectMap: string;
  readonly activeContracts: string;
  readonly lockedZones: Readonly<Record<DeskId, readonly string[]>>;
  readonly recentHandoffs: readonly HandoffEntry[];
  readonly updatedAt: string;
  readonly stats?: SharedContextStats;
}

export interface PublishContextPayload {
  readonly workspaceId?: string;
  readonly workspacePath?: string;
  readonly headline?: string;
  readonly summary: string;
  readonly apiContracts?: string;
  readonly projectMap?: string;
  readonly touchedFiles?: readonly string[];
  readonly lockedPaths?: readonly string[];
  readonly visualState?: DeskVisualState;
}

export interface NativeCodexSessionItem {
  readonly threadId: string;
  readonly title: string;
  readonly cwd: string | null;
  readonly updatedAt: string;
  readonly sourceBadge?: string;
  readonly matchesActiveWorkspace?: boolean;
}
