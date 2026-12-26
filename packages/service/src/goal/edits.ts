import type {
  MilestoneEdit,
  MilestoneRecord,
  SessionEvent,
  StepRequest,
} from "@office-town/contract";
import { isChiefTask } from "../chief/chief.ts";
import type { Message } from "../registry/session-registry.ts";
import { RecordNotFoundError, type Store } from "../store/store.ts";
import { deliver } from "../team/direct-message.ts";
import { latestSession, tellOwner } from "../team/lead.ts";
import { type TeamContext, TeamError } from "../team/members.ts";
import { LEAD_CHECKS, leadMilestones, SOLO_MILESTONES } from "./briefs.ts";
import { milestoneMap, milestonesOn, ownsGoal } from "./record.ts";
import { tellWorkers } from "./tools.ts";

type Edit = "added" | "changed" | "removed";

// Whoever keeps the plan acts on a change: the lead or solo agent.
function ownerOf({ store }: TeamContext, taskId: string): string | undefined {
  if (isChiefTask(store, taskId)) return undefined;
  return store.getTask(taskId)?.leadAgentId ?? store.listSessions(taskId)[0]?.agentId;
}

function editText(store: Store, edit: Edit, { key, outcome, taskId }: MilestoneRecord): string {
  const map = `The plan now:\n${milestoneMap(store, taskId)}`;
  if (edit === "removed") {
    return `The user removed milestone ${key}, "${outcome}". It no longer counts.\n\n${map}`;
  }
  const next =
    edit === "added"
      ? `The user added milestone ${key}: "${outcome}". Work out what it needs, then call set_milestones with its checks and put it where it fits best in the order.`
      : `The user changed milestone ${key}. Work it as it reads now; anything already checked on it is checked again.`;
  return `${next}\n\n${map}`;
}

// Stored at once; the agent gets the exact words at its next tool end (D-77, D-83).
export class MilestoneEdits {
  readonly #context: TeamContext;
  // Sessions told a change that they have yet to take.
  readonly #told = new Set<string>();
  // Tasks turned on while their agent was at work, which has yet to hear how to plan.
  readonly #turnedOn = new Set<string>();

  constructor(context: TeamContext) {
    this.#context = context;
    context.registry.subscribe(({ event }) => this.#follow(event));
  }

  async setOn(taskId: string, on: boolean): Promise<void> {
    const { store } = this.#context;
    const pieces = store.listPieces(taskId).flatMap((piece) => piece.pieceTaskId ?? []);
    for (const id of [taskId, ...pieces]) {
      if (on && !milestonesOn(store, id) && store.listSessions(id).length > 0)
        this.#turnedOn.add(id);
      else if (!on) this.#turnedOn.delete(id);
      store.setTaskMilestones(id, on);
      if (!on) await this.#endChecks(id);
    }
  }

  // Told while they still count as being checked, so the task never reads finished in between.
  async #endChecks(taskId: string): Promise<void> {
    const { store } = this.#context;
    const open = store.listMilestones(taskId).filter((one) => one.checking || one.cutOff);
    try {
      if (open.some((one) => one.checking)) {
        await tellOwner(this.#context, taskId, {
          text: "The user turned milestones off, so the check you wait for is stopped. Carry on with the work without milestones, and check it yourself.",
          origin: { kind: "notice", summary: "Milestones are off now" },
        });
      }
    } finally {
      for (const { id } of open) {
        if (store.getMilestone(id) !== undefined) {
          store.updateMilestone(id, { checking: undefined, cutOff: undefined });
        }
      }
    }
  }

  async add(taskId: string, outcome: string): Promise<MilestoneRecord> {
    const { store } = this.#context;
    if (store.getTask(taskId) === undefined) throw new RecordNotFoundError("task");
    const owner = ownerOf(this.#context, taskId);
    const milestone = store.createMilestone({
      taskId,
      outcome,
      origin: "user",
      ...(owner === undefined ? {} : { delivery: { agentId: owner, state: "telling" } }),
    });
    await this.#tell(milestone, "added");
    return store.getMilestone(milestone.id) ?? milestone;
  }

  async change(id: string, edit: MilestoneEdit): Promise<MilestoneRecord> {
    const { store } = this.#context;
    const before = store.getMilestone(id);
    if (before === undefined) throw new RecordNotFoundError("milestone");
    const waitForUser = (edit.waitForUser ?? before.waitForUser === true) ? true : undefined;
    const outcome = edit.outcome ?? before.outcome;
    const checks = edit.checks ?? before.checks.map((check) => check.text);
    const reworded =
      outcome !== before.outcome ||
      checks.join("\n") !== before.checks.map((check) => check.text).join("\n");
    if (!reworded) {
      return waitForUser === before.waitForUser
        ? before
        : store.updateMilestone(id, { waitForUser });
    }
    const owner = ownerOf(this.#context, before.taskId);
    // What the user wants now is new, so an earlier check no longer holds.
    const milestone = store.updateMilestone(id, {
      outcome,
      checks: checks.map((text) => ({ text })),
      waitForUser,
      status: "not_started",
      checking: undefined,
      cutOff: undefined,
      rounds: 0,
      proof: undefined,
      reportedBy: undefined,
      changedBy: "user",
      delivery: owner === undefined ? undefined : { agentId: owner, state: "telling" },
    });
    await this.#tell(milestone, "changed");
    return store.getMilestone(id) ?? milestone;
  }

  async remove(id: string): Promise<void> {
    const { store } = this.#context;
    const milestone = store.getMilestone(id);
    if (milestone === undefined) throw new RecordNotFoundError("milestone");
    store.removeMilestone(id);
    await this.#tell(milestone, "removed");
  }

  // Steps are the agent's own list in its AI app, so the user can only ask.
  async askStep(taskId: string, { agentId, change, step }: StepRequest): Promise<void> {
    const session = latestSession(this.#context, taskId, agentId);
    if (session === undefined) throw new TeamError("This agent has not worked on this task.");
    const text =
      change === "add"
        ? `The user asks you to add a step to your todo list: "${step}". Add it to your list and work it in.`
        : `The user asks you to drop the step "${step}" from your todo list. Take it off your list and skip it.`;
    await this.#send(session.taskId, agentId, {
      text,
      origin: {
        kind: "milestones",
        summary: change === "add" ? "The user asked for a step" : "The user asked to drop a step",
      },
    });
  }

  async #tell(milestone: MilestoneRecord, edit: Edit): Promise<void> {
    const { store } = this.#context;
    const owner = ownerOf(this.#context, milestone.taskId);
    if (owner === undefined) return;
    tellWorkers(this.#context, milestone.taskId);
    await this.#send(milestone.taskId, owner, {
      text: editText(store, edit, milestone),
      origin: { kind: "milestones", summary: `The user ${edit} a milestone` },
    });
  }

  async #send(taskId: string, agentId: string, message: Message): Promise<void> {
    const session = latestSession(this.#context, taskId, agentId);
    if (session === undefined) return;
    await deliver(this.#context, session, message);
  }

  // An AI app reads its tools once, so one turned on mid-task reaches an agent at its next
  // start; a lead or solo agent that has none to keep yet is told then.
  #onStart(sessionId: string): void {
    const { store, registry } = this.#context;
    const session = store.getSession(sessionId);
    if (session === undefined || !ownsGoal(store, session)) return;
    if (!this.#turnedOn.delete(session.taskId)) return;
    const lead = store.getTask(session.taskId)?.leadAgentId === session.agentId;
    const text = lead
      ? `${leadMilestones(store, session.taskId)}\n\n${LEAD_CHECKS}`
      : SOLO_MILESTONES;
    registry
      .tell(sessionId, { text, origin: { kind: "notice", summary: "Milestones are on now" } })
      .catch((error: unknown) => {
        console.error("Could not tell the agent that milestones are on.", error);
      });
  }

  // Taken once the agent's next turn starts with it (D-77).
  #follow(event: SessionEvent): void {
    const { store } = this.#context;
    if (event.type === "session.started") {
      this.#onStart(event.sessionId);
      return;
    }
    if (event.type === "message" && event.payload.origin?.kind === "milestones") {
      this.#told.add(event.sessionId);
      return;
    }
    if (event.type !== "turn.started" || !this.#told.has(event.sessionId)) return;
    this.#told.delete(event.sessionId);
    const session = store.getSession(event.sessionId);
    if (session === undefined) return;
    for (const milestone of store.listMilestones(session.taskId)) {
      const { delivery } = milestone;
      if (delivery?.state === "telling" && delivery.agentId === session.agentId) {
        store.updateMilestone(milestone.id, { delivery: { ...delivery, state: "taken" } });
      }
    }
  }
}
