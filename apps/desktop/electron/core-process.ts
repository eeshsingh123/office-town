import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import {
  type CoreReady,
  coreDamagedSchema,
  coreReadySchema,
  RESTART_EXIT_CODE,
} from "@office-town/contract";

const STOP_TIMEOUT_MS = 15_000;
const LOG_TAIL_CHARACTERS = 4000;

export interface CoreCommand {
  executable: string;
  args: string[];
  env: NodeJS.ProcessEnv;
}

interface CoreOptions {
  // With the end of what it logged.
  onCrash: (log: string) => Promise<void>;
  // It ended only to be started again, such as on a restored copy.
  onRestart?: () => Promise<void>;
  // Each thing it logs, as it comes.
  onLog?: (text: string) => void;
  stopTimeoutMs?: number;
}

export interface CoreProcess {
  ready: CoreReady;
  stop(): Promise<void>;
}

class CoreStartError extends Error {
  constructor(log: string) {
    super(log.trim() === "" ? "Try opening it again." : log.trim());
    this.name = "CoreStartError";
  }
}

// Its saved history is damaged; `copyAt` is when the newest good copy was made.
export class CoreDamagedError extends CoreStartError {
  readonly copyAt: string | undefined;

  constructor(log: string, copyAt: string | undefined) {
    super(log);
    this.name = "CoreDamagedError";
    this.copyAt = copyAt;
  }
}

function parseLine(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
}

// Outside Windows, `pid` must lead its own process group (started `detached`).
export function killTree(pid: number): Promise<void> {
  if (process.platform !== "win32") {
    process.kill(-pid, "SIGKILL");
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    execFile("taskkill", ["/pid", String(pid), "/t", "/f"], { windowsHide: true }, (error) =>
      error === null ? resolve() : reject(error),
    );
  });
}

export async function startCore(
  command: CoreCommand,
  { onCrash, onRestart, onLog, stopTimeoutMs = STOP_TIMEOUT_MS }: CoreOptions,
): Promise<CoreProcess> {
  const child = spawn(command.executable, command.args, {
    env: command.env,
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
    // Its own process group on Linux, so a kill reaches everything it started.
    detached: process.platform !== "win32",
  });
  let log = "";
  child.stderr.setEncoding("utf8").on("data", (text: string) => {
    process.stderr.write(text);
    onLog?.(text);
    log = (log + text).slice(-LOG_TAIL_CHARACTERS);
  });
  const exited = once(child, "exit");
  let state: "starting" | "running" | "stopping" = "starting";
  exited
    .then(([code, signal]) => {
      if (state !== "running") return;
      if (code === RESTART_EXIT_CODE && onRestart !== undefined) return onRestart();
      onLog?.(`The core stopped by itself (${code ?? signal}).`);
      return onCrash(log);
    })
    .catch((error: unknown) => console.error("Could not handle the core stopping.", error));

  const lines = createInterface({ input: child.stdout });
  const first = await Promise.race([once(lines, "line"), exited.then(() => undefined)]);
  if (first === undefined) throw new CoreStartError(log);
  const said = parseLine(String(first[0]));
  const damage = coreDamagedSchema.safeParse(said).data;
  if (damage !== undefined) throw new CoreDamagedError(log, damage.damaged.copyAt);
  const ready = coreReadySchema.safeParse(said).data;
  if (ready === undefined) {
    child.kill();
    throw new CoreStartError(`Try opening it again. It printed: ${first[0]}`);
  }
  state = "running";

  return {
    ready,
    stop: async () => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      state = "stopping";
      child.stdin.end();
      const stopped = await Promise.race([
        exited.then(() => true),
        delay(stopTimeoutMs, false, { ref: false }),
      ]);
      if (stopped || child.pid === undefined) return;
      await killTree(child.pid);
      await exited;
    },
  };
}
