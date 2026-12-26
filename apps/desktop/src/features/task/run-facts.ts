import type { SessionRecord } from "@office-town/contract";
import { useShallow } from "zustand/react/shallow";
import { type Agent, runsOn, useLevel } from "../../store/agents.ts";
import { useApp, useHarnessName } from "../../store/app-store.ts";
import { useTraces } from "../../store/live.ts";
import { isOpen } from "../../store/records.ts";
import { scratchAlias } from "../../store/workspaces.ts";
import type { TokenTotals, Trace } from "../../trace/trace.ts";
import { AUTONOMY } from "../../ui/autonomy.ts";
import { compactCount, elapsed, environmentName } from "../../ui/format.ts";
import { useNow } from "../../ui/use-now.ts";
import { sumUsage } from "../departments/usage.ts";
import { useModelsFor } from "../profiles/model-line.ts";
import { effortName, modelName } from "../profiles/model-name.ts";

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

// The model alone, from the traces already in: a name is no reason to load every run.
export function useRunModel(agent: Agent): string {
  const on = runsOn(agent);
  const models = useModelsFor(on);
  // The model a run said it was on, from the last one started on this same pick.
  const reported = useApp((state) =>
    agent.sessions
      .filter(({ options }) => options.harness === on.harness && options.model === on.model)
      .map((session) => state.traces[session.id]?.model)
      .findLast((model) => model !== undefined),
  );
  const picked = modelName(models, on.model);
  const ran = reported === undefined ? undefined : modelName(models, reported);
  // At work, what it runs on; stopped, the pick, as the model picker names it.
  return (isOpen(agent.latest) ? (ran ?? picked) : (picked ?? ran)) ?? "Default model";
}

// What an agent runs on, for the side panel and the task page's run card. Counting its tokens
// loads every run it had, so a closed card leaves that for when it opens.
export function useRunFacts(agent: Agent, counting = true): RunFacts {
  const { latest } = agent;
  const first = agent.sessions[0] ?? latest;
  const { options } = latest;
  const on = runsOn(agent);
  const working = isOpen(latest);
  // A working agent's time counts up every second, not only when its trace changes.
  useNow(1000, working);
  // Newest first, so the trace on screen is not kept waiting behind older ones.
  useTraces(counting ? agent.sessions.map((session) => session.id).reverse() : []);
  const traces = useApp(
    useShallow((state) => agent.sessions.flatMap((session) => state.traces[session.id] ?? [])),
  );
  const harness = useHarnessName(on.harness);
  const level = useLevel(agent.record);
  const model = useRunModel(agent);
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
    ...(on.effort === undefined ? {} : { effort: effortName(on.effort) }),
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
