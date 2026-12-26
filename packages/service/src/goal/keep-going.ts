import type { SessionActivity } from "../registry/activity.ts";
import type { TeamContext } from "../team/members.ts";
import { leftToDo, milestonesOn, ownsGoal } from "./record.ts";

// Past this without a milestone moving, the agent has its reasons.
const MAX_REMINDERS = 2;

// An owner that ends its turn with milestones open and nothing out is asked to go on. Listens
// before the task's state does, so the goal never reads finished in between.
export function keepGoing(
  { store, registry }: TeamContext,
  activity: SessionActivity,
  handingOver: (sessionId: string) => boolean,
): void {
  const reminded = new Map<string, { progress: string; times: number }>();
  registry.subscribe(({ event }) => {
    if (event.type !== "turn.ended" || event.payload.outcome !== "completed") return;
    const { sessionId } = event;
    const session = store.getSession(sessionId);
    if (session === undefined || handingOver(sessionId)) return;
    const { taskId } = session;
    if (!milestonesOn(store, taskId) || !ownsGoal(store, session)) return;
    const task = store.getTask(taskId);
    if (task?.paused !== undefined || task?.reviewedAt !== undefined) return;
    const left = leftToDo(store, taskId);
    const all = store.listMilestones(taskId);
    const busy =
      all.some((one) => one.checking) ||
      store.listDelegations(taskId).some((part) => part.status === "working") ||
      store.listPendingRequests().requests.some((request) => request.taskId === taskId) ||
      (activity.of(sessionId)?.subAgents.size ?? 0) > 0 ||
      store.owesTurn(sessionId);
    if (left.length === 0 || busy) return;
    const progress = all.map((one) => `${one.id}:${one.status}:${one.rounds}`).join();
    const before = reminded.get(taskId);
    const times = before?.progress === progress ? before.times : 0;
    if (times >= MAX_REMINDERS) return;
    reminded.set(taskId, { progress, times: times + 1 });
    const keys = left.map((one) => one.key).join(", ");
    registry
      .tell(sessionId, {
        text: `Still open: ${keys}. Go on with ${left[0]?.key}: finish it and call check_milestone, or change the plan with set_milestones if it no longer fits. If you need the user, ask with ask_user. If the user told you to stop here, say so in one line and end your turn.`,
        origin: { kind: "notice", summary: "Asked to go on with the open milestones" },
      })
      .catch((error: unknown) => {
        console.error("Could not ask an agent to go on.", error);
      });
  });
}
