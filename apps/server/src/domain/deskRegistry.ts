import {
  DEFAULT_DESK_DEFINITIONS,
  type DeskDefinition,
  type DeskId,
  type DeskLiveState,
  type DeskModelConfig,
  type DeskVisualState,
  type ModelCatalogInfo,
} from '@agent-studio/shared';

function getDefaultModelForDesk(
  deskId: DeskId,
  catalog: ModelCatalogInfo,
): DeskModelConfig {
  if (deskId === 'agy-lead') {
    return { model: catalog.defaultAgyModel, effort: catalog.defaultAgyEffort };
  }
  if (deskId === 'codex-qa') {
    const hasAutoReview = catalog.codexModels.some((m) => m.slug === 'codex-auto-review');
    return {
      model: hasAutoReview ? 'codex-auto-review' : catalog.defaultCodexModel,
      effort: catalog.defaultCodexEffort,
    };
  }
  return {
    model: catalog.defaultCodexModel,
    effort: catalog.defaultCodexEffort,
  };
}

export class DeskRegistry {
  private readonly definitions = new Map<DeskId, DeskDefinition>();
  private readonly modelConfigs = new Map<DeskId, DeskModelConfig>();
  private readonly workspaceStates = new Map<string, Map<DeskId, DeskLiveState>>();
  private readonly onUpdate: (desk: DeskLiveState) => void;

  constructor(
    onUpdate: (desk: DeskLiveState) => void,
    catalog: ModelCatalogInfo,
    savedSettings?: Map<DeskId, DeskModelConfig>,
  ) {
    this.onUpdate = onUpdate;
    for (const def of DEFAULT_DESK_DEFINITIONS) {
      this.definitions.set(def.id, def);
      const rawSaved = savedSettings?.get(def.id);
      const modelConfig = rawSaved
        ? {
            model: rawSaved.model === 'Antigravity App (Live)' ? null : rawSaved.model,
            effort: rawSaved.effort,
          }
        : getDefaultModelForDesk(def.id, catalog);
      this.modelConfigs.set(def.id, modelConfig);
    }
    this.ensureWorkspace('');
  }

  private ensureWorkspace(workspaceId = ''): Map<DeskId, DeskLiveState> {
    const key = workspaceId || '';
    const existing = this.workspaceStates.get(key);
    if (existing) {
      return existing;
    }

    const now = new Date().toISOString();
    const map = new Map<DeskId, DeskLiveState>();
    for (const def of DEFAULT_DESK_DEFINITIONS) {
      const modelConfig = this.modelConfigs.get(def.id) ?? { model: null, effort: 'high' };
      map.set(def.id, {
        workspaceId: key,
        definition: def,
        visualState: 'idle',
        activeTaskId: null,
        headline: def.id === 'agy-lead' ? 'Đồng bộ Antigravity App' : 'Sẵn sàng nhận lệnh',
        detail: def.specialtySummary,
        modelConfig,
        lockedPaths: [],
        updatedAt: now,
      });
    }
    this.workspaceStates.set(key, map);
    return map;
  }

  getDefinition(deskId: DeskId): DeskDefinition {
    const def = this.definitions.get(deskId);
    if (!def) {
      throw new Error(`Bàn chuyên môn không hợp lệ: ${deskId}`);
    }
    return def;
  }

  getState(deskId: DeskId, workspaceId = ''): DeskLiveState {
    const state = this.ensureWorkspace(workspaceId).get(deskId);
    if (!state) {
      throw new Error(`Không tồn tại bàn ${deskId}`);
    }
    return state;
  }

  listStates(workspaceId = ''): DeskLiveState[] {
    return Array.from(this.ensureWorkspace(workspaceId).values());
  }

  setModelConfig(
    deskId: DeskId,
    modelConfig: DeskModelConfig,
    workspaceId = '',
  ): DeskLiveState {
    this.modelConfigs.set(deskId, modelConfig);
    const now = new Date().toISOString();
    this.ensureWorkspace(workspaceId);

    for (const [wsId, map] of this.workspaceStates.entries()) {
      const current = map.get(deskId);
      if (!current) {
        continue;
      }
      const updated: DeskLiveState = {
        ...current,
        workspaceId: wsId,
        modelConfig,
        updatedAt: now,
      };
      map.set(deskId, updated);
      this.onUpdate(updated);
    }

    return this.getState(deskId, workspaceId);
  }

  syncLockedZones(
    zones: Readonly<Record<DeskId, readonly string[]>>,
    workspaceId = '',
  ): void {
    const map = this.ensureWorkspace(workspaceId);
    for (const deskId of ['agy-lead', 'codex-logic', 'codex-qa'] as const) {
      const current = map.get(deskId);
      if (!current) {
        continue;
      }
      const nextLocks = zones[deskId] ?? [];
      if (JSON.stringify(current.lockedPaths) !== JSON.stringify(nextLocks)) {
        const updated: DeskLiveState = {
          ...current,
          workspaceId,
          lockedPaths: [...nextLocks],
          updatedAt: new Date().toISOString(),
        };
        map.set(deskId, updated);
        this.onUpdate(updated);
      }
    }
  }

  transition(
    deskId: DeskId,
    patch: {
      visualState: DeskVisualState;
      activeTaskId: string | null;
      headline: string;
      detail: string;
    },
    workspaceId = '',
  ): DeskLiveState {
    const map = this.ensureWorkspace(workspaceId);
    const current = this.getState(deskId, workspaceId);
    const updated: DeskLiveState = {
      ...current,
      workspaceId,
      visualState: patch.visualState,
      activeTaskId: patch.activeTaskId,
      headline: patch.headline,
      detail: patch.detail,
      updatedAt: new Date().toISOString(),
    };
    map.set(deskId, updated);
    this.onUpdate(updated);
    return updated;
  }

  resetToIdle(deskId: DeskId, workspaceId = ''): DeskLiveState {
    const current = this.getState(deskId, workspaceId);
    return this.transition(
      deskId,
      {
        visualState: 'idle',
        activeTaskId: null,
        headline: deskId === 'agy-lead' ? 'Đồng bộ Antigravity App' : 'Sẵn sàng nhận lệnh',
        detail: current.definition.specialtySummary,
      },
      workspaceId,
    );
  }

  resetIfBoundToTask(deskId: DeskId, taskId: string, workspaceId = ''): void {
    const map = this.ensureWorkspace(workspaceId);
    const current = map.get(deskId);
    if (current && current.activeTaskId === taskId) {
      this.resetToIdle(deskId, workspaceId);
    }
  }
}
