import type { SessionRecord } from "@office-town/contract";
import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import type { Agent } from "../../store/agents.ts";
import { useLevel } from "../../store/agents.ts";
import { useApp, useHarnessName } from "../../store/app-store.ts";
import { useTraces } from "../../store/live.ts";
import { isOpen } from "../../store/records.ts";
import { scratchAlias } from "../../store/workspaces.ts";
import type { TokenTotals, Trace } from "../../trace/trace.ts";
import { AUTONOMY } from "../../ui/autonomy.ts";
import { compactCount, elapsed, environmentName } from "../../ui/format.ts";
import { sumUsage } from "../departments/usage.ts";
import { useModelName } from "../profiles/model-line.ts";
import { effortName } from "../profiles/model-name.ts";

export interface RunFacts {
  harness: string;
  model: string;
  effort?: string;
  permissions: { label: string; description: string };
  machine: string;
  folder?: string;
  folderAlias?: string;
  startedAt: string;
  duration: string;
  // Undefined until every session's trace is in, so a partial sum never shows.
  tokens: TokenTotals | undefined;
}

// A session cut off when the app closed has no end, so its last activity stands in.
function endOf(latest: SessionRecord, traces: readonly Trace[]): string {
  if (latest.endedAt !== undefined) return latest.endedAt;
  if (isOpen(latest)) return new Date().toISOString();
  const times = traces.flatMap((trace) =>
    [...trace.items.values()].flatMap((item) =>
      item.kind === "action"
        ? [item.endedAt ?? item.startedAt]
        : item.kind === "message"
          ? [item.at]
          : [],
    ),
  );
  return times.reduce((last, time) => (time > last ? time : last), latest.createdAt);
}

// A working agent's time counts up every second, not only when its trace changes.
function useSecondTick(on: boolean): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => setTick((tick) => tick + 1), 1000);
    return () => clearInterval(timer);
  }, [on]);
}

// What an agent runs on, for the side panel and the task page's run card.
export function useRunFacts(agent: Agent): RunFacts {
  const { latest } = agent;
  const first = agent.sessions[0] ?? latest;
  const { options } = latest;
  const working = isOpen(latest);
  useSecondTick(working);
  // Newest first, so the trace on screen is not kept waiting behind older ones.
  useTraces(agent.sessions.map((session) => session.id).reverse());
  const traces = useApp(
    useShallow((state) => agent.sessions.flatMap((session) => state.traces[session.id] ?? [])),
  );
  const harness = useHarnessName(options.harness);
  const level = useLevel(agent.record);
  const model = useModelName(
    options,
    traces.findLast((trace) => trace.model !== undefined)?.model ?? options.model,
  );
  // A department shares one Scratch folder, so it goes by the department's name.
  const department = useApp((state) =>
    agent.record.departmentId === undefined
      ? undefined
      : state.departments[agent.record.departmentId],
  );
  const owner = department?.name ?? agent.name;
  return {
    harness,
    model,
    ...(options.effort === undefined ? {} : { effort: effortName(options.effort) }),
    permissions: AUTONOMY[level],
    machine: environmentName(options.environment),
    ...(options.workspacePath === undefined
      ? {}
      : {
          folder: options.workspacePath,
          folderAlias: scratchAlias(options.workspacePath, owner, first.createdAt),
        }),
    startedAt: first.createdAt,
    duration: elapsed(first.createdAt, endOf(latest, traces)),
    tokens: countedTokens(traces, agent.sessions.length, working),
  };
}

// Some providers, such as OpenCode, report tokens only when a turn ends, so a working agent with
// none yet shows as counting rather than as 0.
function countedTokens(
  traces: readonly Trace[],
  sessions: number,
  working: boolean,
): TokenTotals | undefined {
  if (traces.length !== sessions) return undefined;
  const tokens = sumUsage(traces);
  const none = tokens.inputTokens === 0 && tokens.outputTokens === 0;
  return working && none ? undefined : tokens;
}

export function tokenLine(tokens: TokenTotals | undefined): string {
  if (tokens === undefined) return "Counting tokens";
  const { inputTokens, outputTokens, cachedInputTokens } = tokens;
  return `${compactCount(inputTokens - cachedInputTokens + outputTokens)} tokens`;
}
