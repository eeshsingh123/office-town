import type { MilestoneRecord } from "@office-town/contract";
import { z } from "zod";
import { SessionNotRunningError } from "../registry/session-registry.ts";
import { isOpen } from "../team/lead.ts";
import type { TeamContext } from "../team/members.ts";
import { AUTO_ANSWER, putQuestion } from "../tools/ask-user.ts";
import { type Caller, defineTool, ToolError } from "../tools/tools.ts";
import type { MilestoneChecks } from "./milestone-checks.ts";
import { milestoneMap, milestonesOn, ownsGoal, partsAtWorkOn } from "./record.ts";

// More than this is detail that belongs in the checks. The user may add beyond it.
const MAX_MILESTONES = 10;
const MAX_CHECKS = 6;

const REMOVE = "Remove";
const KEEP = "Keep";

const milestoneInput = z.object({
  id: z.string().min(1).optional().describe("Such as M2, for one that is on the list already."),
  outcome: z
    .string()
    .trim()
    .min(1)
    .describe("What works once it is reached, in one short plain sentence the user would use."),
  checks: z
    .array(z.string().trim().min(1))
    .min(1)
    .describe(
      `Each one thing to try and what should happen, exact enough for someone else. At most ${MAX_CHECKS}.`,
    ),
});
type MilestoneInput = z.infer<typeof milestoneInput>;

const textsOf = (milestone: MilestoneRecord) => milestone.checks.map((check) => check.text);

// The user's words, and what was already tried, may gain checks but never lose any.
function checkReword(known: MilestoneRecord, next: MilestoneInput): void {
  const same =
    known.outcome === next.outcome && textsOf(known).join("\n") === next.checks.join("\n");
  if (same) return;
  if (known.checking) throw new ToolError(`${known.key} is being checked; leave it as it is.`);
  const users = known.origin === "user" || known.changedBy === "user";
  if (!users && known.rounds === 0) return;
  const kept =
    known.outcome === next.outcome && textsOf(known).every((text) => next.checks.includes(text));
  if (!kept) {
    throw new ToolError(
      `${known.key} ${users ? "is in the user's own words" : "was checked already"}: you may add checks to it, but not reword or remove any. If it must change, ask the user with ask_user.`,
    );
  }
}

// A failed check and the user may add more than the agent may, and those stay.
function checkCount(known: MilestoneRecord | undefined, next: MilestoneInput): void {
  if (next.checks.length <= Math.max(MAX_CHECKS, known?.checks.length ?? 0)) return;
  throw new ToolError(
    `"${next.outcome}" has more than ${MAX_CHECKS} checks. Merge some, or split the milestone.`,
  );
}

// Workers at work hear the new plan once; the rest read it in their next part.
export function tellWorkers({ store, registry }: TeamContext, taskId: string): void {
  const text = `The team's plan changed. It is now:\n${milestoneMap(store, taskId)}\n\nCarry on with your part, and work in what changes it.`;
  for (const part of store.listDelegations(taskId)) {
    const session = store.getSession(part.workerSessionId);
    if (part.status !== "working" || session === undefined || !isOpen(session)) continue;
    registry
      .tell(session.id, { text, origin: { kind: "notice", summary: "The milestones changed" } })
      .catch((error: unknown) => {
        if (error instanceof SessionNotRunningError) return;
        console.error("Could not tell a worker the new plan.", error);
      });
  }
}

function askToDrop(context: TeamContext, caller: Caller, dropped: MilestoneRecord[], why: string) {
  const { store, registry } = context;
  const names = dropped.map((one) => `"${one.outcome}"`).join(", ");
  putQuestion(
    registry,
    caller.sessionId,
    {
      text: `Remove ${dropped.length === 1 ? "this milestone" : "these milestones"}?\n\n${dropped.map((one) => `- ${one.outcome}`).join("\n")}\n\n${why}`,
      options: [{ label: REMOVE }, { label: KEEP }],
      multiSelect: false,
    },
    (selected) => {
      if (selected.length !== 1 || selected[0] !== REMOVE) {
        return selected[0] === KEEP || selected.includes(AUTO_ANSWER)
          ? `${names} stays in the plan. Work on it, or say in your final message why it is not done.`
          : `The user answered about removing ${names}: ${selected.join(", ")}\nDo what they say.`;
      }
      for (const one of dropped) {
        if (store.getMilestone(one.id) !== undefined) store.removeMilestone(one.id);
      }
      tellWorkers(context, caller.taskId);
      return `The user agreed: ${names} is off the plan.`;
    },
  );
}

function setMilestones(context: TeamContext) {
  const { store } = context;
  return defineTool({
    name: "set_milestones",
    description:
      "Write or change the plan the user follows: the milestones still to reach, in the order " +
      "you will reach them. Always send every open one, with its id, plus any new ones without " +
      "an id; those reached stay by themselves. Call it before other work, and again whenever " +
      `what is left changes. At most ${MAX_MILESTONES} in all: put detail into the checks.`,
    input: z.object({
      milestones: z.array(milestoneInput).describe("Every open milestone, in order."),
      why: z
        .string()
        .trim()
        .min(1)
        .optional()
        .describe("When you change the plan: what you learned, in one plain sentence."),
      drop: z
        .array(z.string().min(1))
        .optional()
        .describe("Ids of milestones no longer needed. The user is asked first."),
    }),
    offeredTo: (caller) => milestonesOn(store, caller.taskId) && ownsGoal(store, caller),
    call({ milestones, why, drop = [] }, caller) {
      const known = store.listMilestones(caller.taskId);
      const find = (id: string) => {
        const found = known.find((one) => one.key === id.trim().toUpperCase());
        if (found === undefined) {
          throw new ToolError(`There is no milestone ${id}. A new one has no id.`);
        }
        return found;
      };
      const dropped = drop.map(find);
      const given = milestones.map((next) => ({
        next,
        known: next.id === undefined ? undefined : find(next.id),
      }));
      const open = known.filter((one) => one.status !== "met");
      const named = new Set([...dropped, ...given.map((one) => one.known)]);
      const missing = open.filter((one) => !named.has(one)).map((one) => one.key);
      if (missing.length > 0) {
        throw new ToolError(
          `${missing.join(", ")} is still open. Send every open milestone, or name it in drop.`,
        );
      }
      const added = given.filter((one) => one.known === undefined);
      if (added.length > 0 && known.length - dropped.length + added.length > MAX_MILESTONES) {
        throw new ToolError(
          `That is more than ${MAX_MILESTONES} milestones. Merge some, or put the detail into their checks.`,
        );
      }
      const changes =
        dropped.length > 0 ||
        given.some(
          ({ next, known: one }) =>
            one === undefined ||
            one.outcome !== next.outcome ||
            textsOf(one).join("\n") !== next.checks.join("\n"),
        );
      if (known.length > 0 && changes && why === undefined) {
        throw new ToolError("Say why the plan changes, in why.");
      }
      const still = given.filter((one) => one.known?.status !== "met");
      for (const { next, known: one } of still) {
        checkCount(one, next);
        if (one !== undefined) checkReword(one, next);
      }
      // Those reached come first, then the rest in the order given.
      const reached = known.filter((one) => one.status === "met").length;
      for (const [index, { next, known: one }] of still.entries()) {
        const position = reached + index + 1;
        if (one === undefined) {
          store.createMilestone({
            taskId: caller.taskId,
            outcome: next.outcome,
            checks: next.checks.map((text) => ({ text })),
            position,
            origin: "agent",
          });
          continue;
        }
        const reworded =
          one.outcome !== next.outcome || textsOf(one).join("\n") !== next.checks.join("\n");
        if (!reworded && one.position === position) continue;
        store.updateMilestone(one.id, {
          position,
          ...(reworded
            ? {
                outcome: next.outcome,
                checks: next.checks.map(
                  (text) => one.checks.find((check) => check.text === text) ?? { text },
                ),
                // The user's own stay marked as theirs, with the checks added to them.
                changedBy: one.changedBy === "user" ? "user" : caller.agentId,
              }
            : {}),
        });
      }
      for (const [index, one] of known.filter((each) => each.status === "met").entries()) {
        if (one.position !== index + 1) store.updateMilestone(one.id, { position: index + 1 });
      }
      if (dropped.length > 0) askToDrop(context, caller, dropped, why ?? "");
      if (known.length > 0 && changes) tellWorkers(context, caller.taskId);
      const asked =
        dropped.length === 0
          ? ""
          : `\n\nThe user is asked about removing ${dropped.map((one) => one.key).join(", ")}. The answer reaches you as a message.`;
      return `The plan:\n${milestoneMap(store, caller.taskId)}${asked}`;
    },
  });
}

function checkMilestone({ store }: TeamContext, checks: MilestoneChecks) {
  return defineTool({
    name: "check_milestone",
    description:
      "Say that a milestone is done, once everything in it is built, put together and saved in " +
      "your folder. Another agent then tries its checks in a copy of your folder, and what it " +
      "found reaches you as a message. End your turn after calling it.",
    input: z.object({
      id: z.string().min(1).describe("The milestone, such as M2."),
      how: z
        .string()
        .trim()
        .min(1)
        .describe("How to install, run and try it, with commands and paths in your folder."),
    }),
    offeredTo: (caller) => milestonesOn(store, caller.taskId) && ownsGoal(store, caller),
    call({ id, how }, caller) {
      const milestone = store.milestoneByKey(caller.taskId, id);
      if (milestone === undefined) throw new ToolError(`There is no milestone ${id}.`);
      if (milestone.status === "met") throw new ToolError(`${milestone.key} is reached already.`);
      const busy = store.listMilestones(caller.taskId).find((one) => one.checking);
      if (busy !== undefined) {
        throw new ToolError(`${busy.key} is being checked. End your turn; its result comes first.`);
      }
      const parts = partsAtWorkOn(store, milestone);
      if (parts.length > 0) {
        const names = parts.map((part) => store.getAgent(part.workerAgentId)?.name ?? "a worker");
        throw new ToolError(`${names.join(", ")} still works on ${milestone.key}.`);
      }
      if (milestone.checks.length === 0) {
        throw new ToolError(`${milestone.key} has no checks yet. Add them with set_milestones.`);
      }
      checks.request(milestone, how);
      return `Another agent checks ${milestone.key} now. End your turn; what it found reaches you as a message.`;
    },
  });
}

export const goalTools = (context: TeamContext, checks: MilestoneChecks) => [
  setMilestones(context),
  checkMilestone(context, checks),
];
