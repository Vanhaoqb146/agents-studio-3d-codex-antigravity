export interface AutoExitControllerOptions {
  readonly enabled: boolean;
  readonly graceMs?: number;
  readonly initialConnectTimeoutMs?: number;
  readonly onExit: () => void;
}

export class AutoExitController {
  private readonly enabled: boolean;
  private readonly graceMs: number;
  private readonly initialConnectTimeoutMs: number;
  private readonly onExit: () => void;

  private hasSeenClient = false;
  private graceTimer: ReturnType<typeof setTimeout> | null = null;
  private initialTimer: ReturnType<typeof setTimeout> | null = null;
  private triggered = false;

  constructor(options: AutoExitControllerOptions) {
    this.enabled = options.enabled;
    this.graceMs = options.graceMs ?? 4000;
    this.initialConnectTimeoutMs = options.initialConnectTimeoutMs ?? 90_000;
    this.onExit = options.onExit;

    if (this.enabled && this.initialConnectTimeoutMs > 0) {
      this.initialTimer = setTimeout(() => {
        if (!this.hasSeenClient && !this.triggered) {
          this.triggered = true;
          this.onExit();
        }
      }, this.initialConnectTimeoutMs);
    }
  }

  handleClientCountChanged(clientCount: number): void {
    if (!this.enabled || this.triggered) {
      return;
    }

    if (clientCount > 0) {
      this.hasSeenClient = true;
      if (this.initialTimer) {
        clearTimeout(this.initialTimer);
        this.initialTimer = null;
      }
      if (this.graceTimer) {
        clearTimeout(this.graceTimer);
        this.graceTimer = null;
      }
      return;
    }

    if (this.hasSeenClient && !this.graceTimer) {
      this.graceTimer = setTimeout(() => {
        this.graceTimer = null;
        if (!this.triggered) {
          this.triggered = true;
          this.onExit();
        }
      }, this.graceMs);
    }
  }

  dispose(): void {
    if (this.graceTimer) {
      clearTimeout(this.graceTimer);
      this.graceTimer = null;
    }
    if (this.initialTimer) {
      clearTimeout(this.initialTimer);
      this.initialTimer = null;
    }
  }
}
