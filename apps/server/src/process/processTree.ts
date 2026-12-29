import { spawn, type ChildProcessByStdio } from 'node:child_process';
import readline from 'node:readline';
import type { Readable, Writable } from 'node:stream';

export type ManagedChildProcess = ChildProcessByStdio<Writable, Readable, Readable>;

export interface SpawnStreamingOptions {
  readonly executable: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly stdinText?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly onStdoutLine: (line: string) => void;
  readonly onStderrLine: (line: string) => void;
}

export interface ManagedProcessHandle {
  readonly pid: number | undefined;
  readonly waitForExit: Promise<{ code: number | null; signal: NodeJS.Signals | null }>;
  interrupt: (forceImmediate?: boolean) => Promise<void>;
}

function forceKillTreeWindows(pid: number): Promise<void> {
  return new Promise((resolve) => {
    const killer = spawn('taskkill.exe', ['/PID', String(pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    killer.on('error', () => resolve());
    killer.on('close', () => resolve());
  });
}

export function spawnStreamingProcess(options: SpawnStreamingOptions): ManagedProcessHandle {
  const child: ManagedChildProcess = spawn(options.executable, [...options.args], {
    cwd: options.cwd,
    env: { ...process.env, ...options.env },
    stdio: ['pipe', 'pipe', 'pipe'],
    shell: false,
    windowsHide: true,
  });

  let exited = false;

  const stdoutReader = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  stdoutReader.on('line', (line) => options.onStdoutLine(line));

  const stderrReader = readline.createInterface({ input: child.stderr, crlfDelay: Infinity });
  stderrReader.on('line', (line) => options.onStderrLine(line));

  if (options.stdinText !== undefined) {
    child.stdin.on('error', () => {
      // Ignore EPIPE if child exits early
    });
    child.stdin.end(options.stdinText, 'utf8');
  } else {
    child.stdin.end();
  }

  const waitForExit = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(
    (resolve, reject) => {
      child.once('error', (err) => {
        exited = true;
        stdoutReader.close();
        stderrReader.close();
        reject(err);
      });
      child.once('close', (code, signal) => {
        exited = true;
        stdoutReader.close();
        stderrReader.close();
        resolve({ code, signal });
      });
    },
  );

  const interrupt = async (forceImmediate = false): Promise<void> => {
    if (exited || !child.pid) {
      return;
    }
    const pid = child.pid;
    if (!forceImmediate) {
      try {
        child.kill('SIGINT');
      } catch {
        // Proceed to tree termination fallback
      }
      const settled = await Promise.race([
        waitForExit.then(() => true).catch(() => true),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 1200)),
      ]);
      if (settled || exited) {
        return;
      }
    }

    if (process.platform === 'win32') {
      await forceKillTreeWindows(pid);
    } else {
      try {
        child.kill('SIGKILL');
      } catch {
        // Already exited
      }
    }
  };

  return {
    pid: child.pid,
    waitForExit,
    interrupt,
  };
}
