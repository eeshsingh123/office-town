import {
  awaitsUser,
  type RunStatus,
  type SessionEvent,
  type SessionRecord,
  type TaskRecord,
  type TaskState,
  taskStatus,
} from "@office-town/contract";
import { isBlocked } from "../chief/plan-graph.ts";
import type { SessionRegistry } from "../registry/session-registry.ts";
import type { Store } from "../store/store.ts";
import { OPEN_CHECK } from "./checks.ts";

const STATE_EVENTS = new Set<SessionEvent["type"]>([
  "session.started",
  "session.ended",
  "turn.started",
  "turn.ended",
  "permission.requested",
  "permission.resolved",
  "question.requested",
  "question.resolved",
  "proposal.requested",
  "proposal.resolved",
  "plan.requested",
  "plan.resolved",
  "checklist.requested",
  "checklist.resolved",
  "retry.requested",
  "retry.resolved",
]);

type WorkOut = (store: Store, taskId: string) => boolean;

// Cut-off delegations count, as Continue hands them out again; a result the lead never got does not.
const delegationsOut: WorkOut = (store, taskId) =>
  store
    .listDelegations(taskId)
    .some(({ status }) => status === "working" || status === "interrupted");

// A waiting piece counts only if it can still start.
const piecesOut: WorkOut = (store, taskId) => {
  const pieces = store.listPieces(taskId);
  return pieces.some(
    (piece) =>
      piece.status === "working" ||
      piece.status === "queued" ||
      (piece.status === "waiting" && !isBlocked(piece, pieces)),
  );
};

// Its department waits too, as a new task would change the work under the checker (D-84).
const checkOpen: WorkOut = (store, taskId) =>
  store.listChecks(taskId).some(({ status }) => OPEN_CHECK.has(status));

// Only for an agent cut off by a restart or a pause, which has yet to hear or ask about it.
const milestonesOut: WorkOut = (store, taskId) =>
  store.getTask(taskId)?.milestones === true &&
  store.listMilestones(taskId).some((one) => one.cutOff || awaitsUser(one));

const workOutChecks: WorkOut[] = [delegationsOut, piecesOut, checkOpen];

// Whether a session's own sub-agents still work, from the one tracker (D-99).
type SubAgentsAt = (sessionId: string) => boolean;

// The store's turn record covers open and cut-off sessions, and is current whichever listener runs
// first. A session whose sub-agents work on after its turn is at work too.
function isWorking(store: Store, session: SessionRecord, subAgentsAt: SubAgentsAt): boolean {
  if (session.status === "starting") return true;
  if (session.status !== "running") return false;
  return store.latestTurn(session.id)?.ended !== true || subAgentsAt(session.id);
}

// Its lead, or else its first agent.
export function topSession(task: TaskRecord, sessions: SessionRecord[]): SessionRecord | undefined {
  const topAgent = task.leadAgentId ?? sessions[0]?.agentId;
  return sessions.findLast((session) => session.agentId === topAgent);
}

// A session cut off by a restart mid-turn never finished.
function finished(store: Store, session: SessionRecord): boolean {
  if (session.endedAt !== undefined && session.status !== "interrupted") return true;
  return store.latestTurn(session.id)?.ended === true;
}

function stateOf(store: Store, task: TaskRecord, subAgentsAt: SubAgentsAt): TaskState {
  const sessions = store.listSessions(task.id);
  // A task starts its first agent at once, so until then it keeps the state it was made with.
  if (sessions.length === 0) return task.state;
  const asking = store.listPendingRequests().requests.some(({ taskId }) => taskId === task.id);
  if (asking) return "waiting";
  if (sessions.some((session) => isWorking(store, session, subAgentsAt))) return "working";
  // A milestone with its checker, or in line for one; none is left so after a restart.
  if (store.listMilestones(task.id).some(({ checking }) => checking)) return "working";
  const top = topSession(task, sessions);
  if (top === undefined) return "idle";
  // A prompt or answer it has yet to act on: its next turn is about to start.
  if (top.status === "running" && store.owesTurn(top.id)) return "working";
  // Marked done by the user: nothing left over keeps it open.
  if (task.reviewedAt !== undefined) return "ended";
  if (!finished(store, top)) return "idle";
  if (top.status === "interrupted" && milestonesOut(store, task.id)) return "idle";
  return workOutChecks.some((check) => check(store, task.id)) ? "idle" : "ended";
}

// Recomputed after each event or record change that can affect it, restart interruptions included.
export class TaskStates {
  readonly #store: Store;
  #subAgentsAt: SubAgentsAt = () => false;

  // Subscribes before the registry exists, so it hears the restart's interruptions.
  constructor(store: Store) {
    this.#store = store;
    store.subscribe((change) => {
      if (change.type === "task") this.#update(change.task.id);
      if (change.type === "delegation") this.#update(change.delegation.taskId);
      if (change.type === "piece") this.#update(change.piece.taskId);
      if (change.type === "check") this.#update(change.check.taskId);
      if (change.type === "milestone") this.#update(change.milestone.taskId);
    });
  }

  follow(registry: SessionRegistry, subAgentsAt?: SubAgentsAt): void {
    if (subAgentsAt !== undefined) this.#subAgentsAt = subAgentsAt;
    registry.subscribe(({ event }) => {
      // A sub-agent's start or end changes the state only once its turn has ended.
      const subAgent = event.type === "action.started" || event.type === "action.ended";
      if (subAgent && this.#store.latestTurn(event.sessionId)?.ended !== true) return;
      if (!subAgent && !STATE_EVENTS.has(event.type)) return;
      const taskId = this.#store.getSession(event.sessionId)?.taskId;
      if (taskId !== undefined) this.#update(taskId);
    });
  }

  #update(taskId: string): void {
    const task = this.#store.getTask(taskId);
    if (task !== undefined) {
      this.#store.setTaskState(taskId, stateOf(this.#store, task, this.#subAgentsAt));
    }
  }
}

// Where a task stands, as Tasks shows it.
export function statusOf(store: Store, task: TaskRecord): RunStatus {
  const sessions = store.listSessions(task.id);
  const openPieces = store
    .listPieces(task.id)
    .some(
      (piece) =>
        piece.status === "waiting" || piece.status === "queued" || piece.status === "working",
    );
  return taskStatus(
    {
      state: task.state,
      reviewed: task.reviewedAt !== undefined,
      isPart: task.parentTaskId !== undefined,
      openPieces,
    },
    topSession(task, sessions)?.status,
  );
}

// The last words of the agent that joined first, the lead or the assistant.
export function resultOf(store: Store, task: TaskRecord): string {
  const sessions = store.listSessions(task.id);
  const top = topSession(task, sessions);
  if (top === undefined) return "";
  for (const session of sessions.filter((each) => each.agentId === top.agentId).reverse()) {
    const text = store.lastMessage(session.id);
    if (text !== undefined) return text;
  }
  return "";
}
