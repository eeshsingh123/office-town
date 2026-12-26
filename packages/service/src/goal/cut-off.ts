import type { Store } from "../store/store.ts";
import { topSession } from "../team/task-state.ts";
import { dropChecks } from "./record.ts";

// After a restart or a pause no checker of the task is left. An agent closed for being idle while
// it waited for one was cut off too, so the task reads as stopped and can be resumed.
export function cutOffChecks(store: Store, taskId: string): void {
  const task = store.getTask(taskId);
  if (task === undefined) return;
  if (store.listMilestones(taskId).some(({ checking }) => checking)) {
    const top = topSession(task, store.listSessions(taskId));
    if (top !== undefined) store.interruptIdle(top.id);
  }
  dropChecks(store, taskId);
  store.stopOpenChecks(taskId);
}
