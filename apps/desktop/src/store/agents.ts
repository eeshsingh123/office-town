import {
  type AgentRecord,
  type Autonomy,
  lowerAutonomy,
  type SessionOptions,
  type SessionRecord,
  type TaskRecord,
} from "@office-town/contract";
import { useMemo } from "react";
import {
  type AgentState,
  agentState,
  isBusy,
  type LiveState,
  liveStateOf,
} from "../trace/progress.ts";
import type { Trace } from "../trace/trace.ts";
import { nameOf } from "./agent-names.ts";
import { type AppState, useApp } from "./app-store.ts";
import { isOpen } from "./records.ts";

// Resuming continues the same agent in a new session of the task.
export interface Agent {
  id: string;
  record: AgentRecord;
  // What people read, such as "Kai"; `handle` ("@kai") is what leads and tools use.
  name: string;
  handle: string;
  colour: string;
  taskId: string;
  task: TaskRecord;
  // Oldest first.
  sessions: SessionRecord[];
  latest: SessionRecord;
}

type Known = Pick<AppState, "agents" | "tasks" | "sessions">;

export function workOf(known: Known, agentId: string, taskId: string): Agent | undefined {
  const record = known.agents[agentId];
  const entry = known.tasks[taskId];
  if (record === undefined || entry === undefined) return undefined;
  const sessions = entry.sessionIds.flatMap((id) => {
    const session = known.sessions[id];
    return session?.agentId === agentId ? [session] : [];
  });
  const latest = sessions.at(-1);
  if (latest === undefined) return undefined;
  const { colour } = record;
  const name = nameOf(record);
  const handle = record.name;
  return { id: agentId, record, name, handle, colour, taskId, task: entry.task, sessions, latest };
}

// The task an agent worked on most recently.
export function agentOf(known: Known, agentId: string): Agent | undefined {
  let latest: SessionRecord | undefined;
  for (const session of Object.values(known.sessions)) {
    if (session.agentId !== agentId) continue;
    if (latest === undefined || session.createdAt > latest.createdAt) latest = session;
  }
  return latest === undefined ? undefined : workOf(known, agentId, latest.taskId);
}

// In join order.
export function agentsInTask(known: Known, taskId: string): Agent[] {
  const ids = new Set(
    (known.tasks[taskId]?.sessionIds ?? []).flatMap((id) => known.sessions[id]?.agentId ?? []),
  );
  return [...ids].flatMap((agentId) => workOf(known, agentId, taskId) ?? []);
}

export type RunsOn = Pick<
  SessionOptions,
  "harness" | "environment" | "model" | "effort" | "accountId"
>;

// What it runs on now, or once it has stopped, what its next message starts it on: a model picked
// since its last run applies from then. The core's own rule on resuming, so both say the same.
export function runsOn({ record, latest }: Pick<Agent, "record" | "latest">): RunsOn {
  if (isOpen(latest)) return latest.options;
  const { harness, model, effort, accountId } = record.settings;
  // The conversation stays on its account, unless it moved to another AI app.
  const account = harness === latest.options.harness ? latest.options.accountId : accountId;
  return {
    harness,
    environment: latest.options.environment,
    ...(model === undefined ? {} : { model }),
    ...(effort === undefined ? {} : { effort }),
    ...(account === undefined ? {} : { accountId: account }),
  };
}

export function stateOf(agent: Agent, traces: Record<string, Trace>, waiting: boolean): AgentState {
  return agentState(agent.latest, traces[agent.latest.id], waiting);
}

// One asking makes it wait for the user; one at work keeps it at work, even if its lead was idle-stopped.
export function taskStateOf(
  agents: readonly Agent[],
  traces: Record<string, Trace>,
  waiting: Set<string>,
): AgentState | undefined {
  const states = agents.map((agent) => stateOf(agent, traces, waiting.has(agent.latest.id)));
  if (states.includes("waiting")) return "waiting";
  return states.find((state) => isBusy(state)) ?? states[0];
}

// By latest task, newest first.
export function useAgents(): Agent[] {
  const agents = useApp((state) => state.agents);
  const tasks = useApp((state) => state.tasks);
  const sessions = useApp((state) => state.sessions);
  return useMemo(() => {
    const latest = new Map<string, SessionRecord>();
    for (const session of Object.values(sessions)) {
      const known = latest.get(session.agentId);
      if (known === undefined || session.createdAt > known.createdAt) {
        latest.set(session.agentId, session);
      }
    }
    return [...latest]
      .flatMap(
        ([agentId, session]) => workOf({ agents, tasks, sessions }, agentId, session.taskId) ?? [],
      )
      .sort((a, b) => b.latest.createdAt.localeCompare(a.latest.createdAt));
  }, [agents, tasks, sessions]);
}

export function useAgent(agentId: string): Agent | undefined {
  const agents = useApp((state) => state.agents);
  const tasks = useApp((state) => state.tasks);
  const sessions = useApp((state) => state.sessions);
  return useMemo(
    () => agentOf({ agents, tasks, sessions }, agentId),
    [agents, tasks, sessions, agentId],
  );
}

export function useSessionAgent(sessionId: string): Agent | undefined {
  const agents = useApp((state) => state.agents);
  const tasks = useApp((state) => state.tasks);
  const sessions = useApp((state) => state.sessions);
  return useMemo(() => {
    const session = sessions[sessionId];
    if (session === undefined) return undefined;
    return workOf({ agents, tasks, sessions }, session.agentId, session.taskId);
  }, [agents, tasks, sessions, sessionId]);
}

export function useLevel(agent: AgentRecord | undefined): Autonomy {
  const department = useApp((state) =>
    agent?.departmentId === undefined ? undefined : state.departments[agent.departmentId],
  );
  const level = department?.autonomy ?? agent?.autonomy ?? "supervised";
  return lowerAutonomy(level, agent?.settings.autonomy);
}

// So each agent's state can be read in one lookup.
export function useWaitingSessions(): Set<string> {
  const waiting = useApp((state) => state.waiting);
  return useMemo(
    () => new Set(Object.values(waiting).map(({ event }) => event.sessionId)),
    [waiting],
  );
}

// The selector returns a word, so a row redraws only when its agent's state changes.
export function useLiveState(agentId: string): LiveState {
  const work = useAgent(agentId);
  const waiting = useWaitingSessions();
  return useApp((state) =>
    work === undefined
      ? "idle"
      : liveStateOf(stateOf(work, state.traces, waiting.has(work.latest.id))),
  );
}

// A department asks when one of its sessions waits on the user, else works while a task runs.
export function departmentStateOf(
  state: Pick<AppState, "waiting" | "sessions" | "tasks">,
  departmentId: string,
): LiveState {
  const waiting = Object.values(state.waiting).some(({ event }) => {
    const session = state.sessions[event.sessionId];
    return session !== undefined && state.tasks[session.taskId]?.task.departmentId === departmentId;
  });
  if (waiting) return "waiting";
  const working = Object.values(state.tasks).some(
    ({ task }) => task.departmentId === departmentId && task.state === "working",
  );
  return working ? "working" : "idle";
}

// Its current task, or else its last one.
export const latestTaskOf = (state: Pick<AppState, "tasks">, departmentId: string) =>
  Object.values(state.tasks)
    .filter(({ task }) => task.departmentId === departmentId)
    .reduce<AppState["tasks"][string] | undefined>(
      (latest, entry) =>
        latest === undefined || entry.task.createdAt > latest.task.createdAt ? entry : latest,
      undefined,
    );

export function useDepartmentState(departmentId: string): LiveState {
  return useApp((state) => departmentStateOf(state, departmentId));
}

interface TaskWithAgents {
  task: TaskRecord;
  // The first is the solo agent or the lead.
  agents: Agent[];
}

// Newest first.
export function useTasksWithAgents(): TaskWithAgents[] {
  const agents = useApp((state) => state.agents);
  const tasks = useApp((state) => state.tasks);
  const sessions = useApp((state) => state.sessions);
  return useMemo(
    () =>
      Object.values(tasks)
        .map(({ task }) => ({ task, agents: agentsInTask({ agents, tasks, sessions }, task.id) }))
        .filter((entry) => entry.agents.length > 0)
        .sort((a, b) => b.task.createdAt.localeCompare(a.task.createdAt)),
    [agents, tasks, sessions],
  );
}
