import { setTimeout as delay } from "node:timers/promises";
import type { Environment, ProcessExit } from "./environment/environment.ts";
import { runProcess } from "./process-runner.ts";

export interface CommandResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

// Runs one command to its end where a harness would run, such as git for a worker in WSL. With
// `timeoutMs`, one that has not ended by then is stopped and refused; git on a large repository is
// slow, so it has none.
export async function runIn(
  environment: Environment,
  command: { binary: string; args: string[]; cwd?: string; env?: Record<string, string> },
  timeoutMs?: number,
): Promise<CommandResult> {
  const lines: string[] = [];
  const exited = Promise.withResolvers<{ exit: ProcessExit; stderr: string }>();
  const running = await runProcess(environment, command, {
    onLine: (line) => lines.push(line),
    onExit: (exit, stderr) => exited.resolve({ exit, stderr }),
  });
  running.closeInput();
  const timer = new AbortController();
  const ended = await Promise.race([
    exited.promise,
    ...(timeoutMs === undefined
      ? []
      : [delay(timeoutMs, undefined, { ref: false, signal: timer.signal })]),
  ]);
  if (ended === undefined) {
    await running.killTree();
    throw new Error(`${command.binary} did not answer in time.`);
  }
  timer.abort();
  const { exit, stderr } = ended;
  return { code: exit.code, stdout: lines.join("\n"), stderr };
}
