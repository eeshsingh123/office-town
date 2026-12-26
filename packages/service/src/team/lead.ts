import type { SessionRecord } from "@office-town/contract";
import { isChiefTask } from "../chief/chief.ts";
import {
  ConversationLostError,
  type Message,
  SessionNotRunningError,
} from "../registry/session-registry.ts";
import { RecordNotFoundError, type Store } from "../store/store.ts";
import type { Caller } from "../tools/tools.ts";
import type { TeamContext } from "./members.ts";

export const isOpen = (session: SessionRecord) =>
  session.status === "starting" || session.status === "running";

// The chief leads its task too, but has no team.
export function leadsTeam(store: Store, caller: Caller): boolean {
  return (
    store.getTask(caller.taskId)?.leadAgentId === caller.agentId &&
    !isChiefTask(store, caller.taskId)
  );
}

export const groupName = (lead: { name: string }) => `${lead.name}'s group`;

// Agents picked together for one task, with no department behind them.
export function isGroupTask(store: Store, taskId: string): boolean {
  return store.getTask(taskId)?.workerAgentIds !== undefined;
}

// At work on a task that has not ended, so it cannot be picked for another.
export function busyAgents(store: Store, agentIds: string[]): string[] {
  const busy = new Set(
    store
      .listActiveTasks()
      .filter((task) => task.state === "working" || task.state === "waiting")
      .flatMap((task) => task.sessions.filter(isOpen).map((session) => session.agentId)),
  );
  return agentIds.filter((id) => busy.has(id));
}

export function latestSession(
  { store }: TeamContext,
  taskId: string,
  agentId: string,
): SessionRecord | undefined {
  return store.listSessions(taskId).findLast((session) => session.agentId === agentId);
}

// A lead the user stopped or that was cut off is left alone; what it missed waits in the records.
// `startOver`: what to do once its conversation is gone, which only the user may choose.
export async function tellLead(
  context: TeamContext,
  taskId: string,
  message: Message,
  startOver?: (session: SessionRecord) => Promise<SessionRecord>,
): Promise<boolean> {
  const leadId = context.store.getTask(taskId)?.leadAgentId;
  if (leadId === undefined) throw new RecordNotFoundError("task");
  return tellAgent(context, taskId, leadId, message, startOver);
}

// The same for whoever the task's work is with: its lead, or its solo agent.
export async function tellOwner(
  context: TeamContext,
  taskId: string,
  message: Message,
  startOver?: (session: SessionRecord) => Promise<SessionRecord>,
): Promise<boolean> {
  const { store } = context;
  const ownerId = store.getTask(taskId)?.leadAgentId ?? store.listSessions(taskId)[0]?.agentId;
  if (ownerId === undefined) return false;
  return tellAgent(context, taskId, ownerId, message, startOver);
}

async function tellAgent(
  context: TeamContext,
  taskId: string,
  agentId: string,
  message: Message,
  startOver: ((session: SessionRecord) => Promise<SessionRecord>) | undefined,
): Promise<boolean> {
  // A second look, for one that was being stopped for being idle when the message came.
  for (let look = 0; look < 2; look += 1) {
    const session = latestSession(context, taskId, agentId);
    if (session === undefined) return false;
    if (!isOpen(session)) {
      if (session.status !== "exited" && session.status !== "failed") return false;
      try {
        await context.registry.resume(session.id, message);
      } catch (error) {
        if (!(error instanceof ConversationLostError) || startOver === undefined) throw error;
        await startOver(session);
      }
      return true;
    }
    try {
      await context.registry.tell(session.id, message);
      return true;
    } catch (error) {
      if (!(error instanceof SessionNotRunningError)) throw error;
    }
  }
  return false;
}
