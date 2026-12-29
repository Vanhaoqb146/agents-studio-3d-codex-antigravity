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
  private readonly states = new Map<DeskId, DeskLiveState>();
  private readonly onUpdate: (desk: DeskLiveState) => void;

  constructor(
    onUpdate: (desk: DeskLiveState) => void,
    catalog: ModelCatalogInfo,
    savedSettings?: Map<DeskId, DeskModelConfig>,
  ) {
    this.onUpdate = onUpdate;
    const now = new Date().toISOString();
    for (const def of DEFAULT_DESK_DEFINITIONS) {
      this.definitions.set(def.id, def);
      const rawSaved = savedSettings?.get(def.id);
      const modelConfig = rawSaved
        ? {
            model: rawSaved.model === 'Antigravity App (Live)' ? null : rawSaved.model,
            effort: rawSaved.effort,
          }
        : getDefaultModelForDesk(def.id, catalog);
      this.states.set(def.id, {
        definition: def,
        visualState: 'idle',
        activeTaskId: null,
        headline: 'Sẵn sàng nhận lệnh',
        detail: def.specialtySummary,
        modelConfig,
        lockedPaths: [],
        updatedAt: now,
      });
    }
  }

  getDefinition(deskId: DeskId): DeskDefinition {
    const def = this.definitions.get(deskId);
    if (!def) {
      throw new Error(`Bàn chuyên môn không hợp lệ: ${deskId}`);
    }
    return def;
  }

  getState(deskId: DeskId): DeskLiveState {
    const state = this.states.get(deskId);
    if (!state) {
      throw new Error(`Không tồn tại bàn ${deskId}`);
    }
    return state;
  }

  listStates(): DeskLiveState[] {
    return Array.from(this.states.values());
  }

  setModelConfig(deskId: DeskId, modelConfig: DeskModelConfig): DeskLiveState {
    const current = this.getState(deskId);
    const updated: DeskLiveState = {
      ...current,
      modelConfig,
      updatedAt: new Date().toISOString(),
    };
    this.states.set(deskId, updated);
    this.onUpdate(updated);
    return updated;
  }

  syncLockedZones(zones: Readonly<Record<DeskId, readonly string[]>>): void {
    for (const deskId of ['agy-lead', 'codex-logic', 'codex-qa'] as const) {
      const current = this.states.get(deskId);
      if (!current) {
        continue;
      }
      const nextLocks = zones[deskId] ?? [];
      if (JSON.stringify(current.lockedPaths) !== JSON.stringify(nextLocks)) {
        const updated: DeskLiveState = {
          ...current,
          lockedPaths: [...nextLocks],
          updatedAt: new Date().toISOString(),
        };
        this.states.set(deskId, updated);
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
  ): DeskLiveState {
    const current = this.getState(deskId);
    const updated: DeskLiveState = {
      ...current,
      visualState: patch.visualState,
      activeTaskId: patch.activeTaskId,
      headline: patch.headline,
      detail: patch.detail,
      updatedAt: new Date().toISOString(),
    };
    this.states.set(deskId, updated);
    this.onUpdate(updated);
    return updated;
  }

  resetToIdle(deskId: DeskId): DeskLiveState {
    const current = this.getState(deskId);
    return this.transition(deskId, {
      visualState: 'idle',
      activeTaskId: null,
      headline: deskId === 'agy-lead' ? 'Đồng bộ Antigravity App' : 'Sẵn sàng nhận lệnh',
      detail: current.definition.specialtySummary,
    });
  }

  resetIfBoundToTask(deskId: DeskId, taskId: string): void {
    const current = this.states.get(deskId);
    if (current && current.activeTaskId === taskId) {
      this.resetToIdle(deskId);
    }
  }
}
