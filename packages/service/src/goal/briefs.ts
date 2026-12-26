import type { MilestoneRecord } from "@office-town/contract";
import type { Store } from "../store/store.ts";
import { milestoneMap, milestonesOn } from "./record.ts";

const PLAN =
  "Milestones are on for this work. Before anything else, understand the request: look at what is there, work out how it will be built, and ask with ask_user if something unclear would change the result. Then call set_milestones with the plan, in order. Each milestone is something real that works and can be tried, never a phase such as research or setup: one plain sentence for the user, and the checks another agent runs to see that it works. Put the riskiest first. The next ones are exact; later ones may be rough, and you make them exact when you get there. A small job has one milestone. A plain question needs none.";

const WORK =
  "Work on one milestone at a time, in order, with the whole plan in mind. When one is done, call check_milestone and end your turn: another agent tries its checks, and what it found reaches you as a message. Only a passed check counts. When you learn something that changes the plan, call set_milestones again, so it always shows what is really left. The user may change it too, and you are told. Names such as M2 are for the team: never use them with the user.";

const HAND_OUT =
  "Hand out the parts of the milestone you are on with delegate, naming the milestone. A part of a later one may start early only when it cannot get in the way.";

// Read by a lead with Milestones on, before it hands anything out.
export const leadMilestones = (store: Store, taskId: string) => {
  const map = milestoneMap(store, taskId);
  return `${PLAN} ${WORK} ${HAND_OUT}${map === "" ? "" : `\n\nThe plan so far:\n${map}`}`;
};

export const SOLO_MILESTONES = `${PLAN} ${WORK}`;

// Takes the place of the line on checking with no rounds of fixing (D-73, D-95).
export const LEAD_CHECKS =
  "Each worker checks its own piece: it builds and its own tests pass. You put the parts of a milestone together and see that the whole builds before you call check_milestone. Another agent does the testing, so run no rounds of your own.";

// What a lead's brief carries: nothing with Milestones off, so the brief reads as before.
export const briefMilestones = (store: Store, taskId: string) =>
  milestonesOn(store, taskId) ? leadMilestones(store, taskId) : undefined;

// Goes with the part, so every worker knows the whole plan and where its part fits.
export function partBrief(store: Store, work: string, milestone: MilestoneRecord): string {
  return `${work}

This part belongs to ${milestone.key}. The team's plan, so you know what the others do and what comes later:
${milestoneMap(store, milestone.taskId)}

Do only your part, but build it to fit the rest. Another agent tries the checks of ${milestone.key} once all its parts are in.`;
}
