import type { PlanStep } from "@office-town/contract";
import { useApp } from "../../store/app-store.ts";
import { isOpen } from "../../store/records.ts";
import { planIsStale } from "../../trace/progress.ts";

export interface AgentPlan {
  plan: readonly PlanStep[];
  stale: boolean;
  live: boolean;
}

// A resumed session reports no plan until it changes, so the latest known one shows.
export function usePlanOf(taskId: string, agentId: string | undefined): AgentPlan | undefined {
  const entry = useApp((state) => state.tasks[taskId]);
  const sessions = useApp((state) => state.sessions);
  const traces = useApp((state) => state.traces);
  if (entry === undefined || agentId === undefined) return undefined;
  const own = entry.sessionIds
    .map((id) => sessions[id])
    .filter((session) => session !== undefined && session.agentId === agentId);
  const latest = own.at(-1);
  const planned = own
    .map((session) => (session === undefined ? undefined : traces[session.id]))
    .findLast((trace) => trace !== undefined && trace.plan.length > 0);
  if (planned === undefined) return undefined;
  return {
    plan: planned.plan,
    stale: planIsStale(planned),
    live: latest !== undefined && isOpen(latest),
  };
}
