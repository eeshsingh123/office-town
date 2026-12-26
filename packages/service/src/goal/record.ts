import type { DelegationRecord, MilestoneRecord } from "@office-town/contract";
import { CHECK_ROUNDS } from "@office-town/contract";
import { isChiefTask } from "../chief/chief.ts";
import type { Store } from "../store/store.ts";
import type { Caller } from "../tools/tools.ts";

export const milestonesOn = (store: Store, taskId: string) =>
  store.getTask(taskId)?.milestones === true;

// A lead or a solo agent. The chief's departments keep their own lists.
export function ownsGoal(store: Store, caller: Pick<Caller, "taskId" | "agentId">): boolean {
  const task = store.getTask(caller.taskId);
  if (task === undefined || isChiefTask(store, caller.taskId)) return false;
  if (task.leadAgentId !== undefined) return task.leadAgentId === caller.agentId;
  return store.getAgent(caller.agentId)?.guest !== true;
}

// Their checks end here. The agent hears it when it next starts, so it asks for them again.
export function dropChecks(store: Store, taskId: string): void {
  for (const milestone of store.listMilestones(taskId)) {
    if (milestone.checking) {
      store.updateMilestone(milestone.id, { checking: undefined, cutOff: true });
    }
  }
}

// What is left to work on. One that did not pass its last round is the user's to decide.
export const leftToDo = (store: Store, taskId: string) =>
  store.listMilestones(taskId).filter((one) => one.status !== "met" && one.rounds < CHECK_ROUNDS);

const partsAtWork = (store: Store, taskId: string) =>
  store.listDelegations(taskId).filter((part) => part.status === "working");

export const partsAtWorkOn = (store: Store, milestone: MilestoneRecord) =>
  partsAtWork(store, milestone.taskId).filter((part) => part.milestoneId === milestone.id);

function partLine(store: Store, part: DelegationRecord): string {
  const worker = store.getAgent(part.workerAgentId)?.name ?? "a worker";
  return part.title === undefined ? worker : `${worker} on "${part.title}"`;
}

const MARKS = { pass: "passed", fail: "failed", not_run: "could not be tried" } as const;

function checkLines(milestone: MilestoneRecord): string[] {
  return milestone.checks.map(({ text, outcome, note }) => {
    const said = outcome === undefined ? "" : ` (${MARKS[outcome]}${note ? `: ${note}` : ""})`;
    return `  - ${text}${said}`;
  });
}

// The whole plan as every agent on the task reads it: what is reached, who is on what, what is left.
export function milestoneMap(store: Store, taskId: string): string {
  const working = partsAtWork(store, taskId);
  return store
    .listMilestones(taskId)
    .flatMap((one) => {
      const parts = working.filter((part) => part.milestoneId === one.id);
      const state =
        one.status === "met"
          ? "reached"
          : one.checking
            ? "being checked"
            : parts.length > 0
              ? `${parts.map((part) => partLine(store, part)).join(", ")}`
              : one.status === "not_met"
                ? "did not pass its check"
                : "to do";
      const line = `- ${one.key} [${state}] ${one.outcome}`;
      return one.status === "met" ? [line] : [line, ...checkLines(one)];
    })
    .join("\n");
}

// "2 of 5 milestones reached", for a chief and for the departments beside this one.
export function progressLine(store: Store, taskId: string): string | undefined {
  const all = store.listMilestones(taskId);
  if (all.length === 0) return undefined;
  const open = all.filter((one) => one.status !== "met");
  const left = open.map((one) => `"${one.outcome}"`).join(", ");
  const count = `${all.length - open.length} of ${all.length} milestones reached`;
  return open.length === 0 ? count : `${count}, not yet: ${left}`;
}

// Written by the core beside each result the lead reads.
export function resultLine(store: Store, part: DelegationRecord): string | undefined {
  const milestone =
    part.milestoneId === undefined ? undefined : store.getMilestone(part.milestoneId);
  if (milestone === undefined || milestone.status === "met") return undefined;
  const others = partsAtWorkOn(store, milestone).filter((one) => one.id !== part.id);
  return others.length === 0
    ? `No other part of ${milestone.key} is out. Once everything in it is put together, call check_milestone.`
    : `Still at work on ${milestone.key}: ${others.map((one) => partLine(store, one)).join(", ")}.`;
}

// Written from the record, so a new session never takes the agent's word for it.
export function handoverProgress(store: Store, caller: Caller): string | undefined {
  if (!milestonesOn(store, caller.taskId)) return undefined;
  const map = milestoneMap(store, caller.taskId);
  if (map === "") return undefined;
  const own = store.workingDelegation(caller.sessionId)?.milestoneId;
  const mine = own === undefined ? undefined : store.getMilestone(own)?.key;
  return `The milestones:\n${map}${mine === undefined ? "" : `\nYour part belongs to ${mine}.`}`;
}
