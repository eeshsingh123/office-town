import { guarded } from "../safely.ts";
import type { Store } from "../store/store.ts";
import type { SessionActivity } from "./activity.ts";
import type { SessionRegistry } from "./session-registry.ts";

const IDLE_MS = 10 * 60 * 1000;
const CHECK_EVERY_MS = 60 * 1000;
// A check this late means the computer slept.
const LATE_MS = 2 * 60 * 1000;

// An idle harness process is held open for nothing. One waiting on the user is not idle, nor is
// one whose sub-agent still works, however quiet: stopping the process would end it (D-71). One that
// never began on its message ends as failed, so its work is tried again or shown as failed.
export function stopIdleAgents(
  registry: SessionRegistry,
  store: Store,
  activity: SessionActivity,
  idleMs = IDLE_MS,
): () => void {
  const everyMs = Math.min(CHECK_EVERY_MS, idleMs);
  let lastCheck = Date.now();
  // When the wait for an answer last started again, after the computer slept.
  let awakeSince = lastCheck;
  const check = () => {
    const waiting = new Set(
      store.listPendingRequests().requests.map(({ event }) => event.sessionId),
    );
    const now = Date.now();
    if (now - lastCheck > everyMs + LATE_MS) awakeSince = now;
    lastCheck = now;
    for (const [sessionId, seen] of activity.entries()) {
      const { turnOpen, lastActive, subAgents, unanswered } = seen;
      if (turnOpen || subAgents.size > 0 || waiting.has(sessionId)) continue;
      if (now - (unanswered ? Math.max(lastActive, awakeSince) : lastActive) < idleMs) continue;
      if (!registry.isRunning(sessionId)) continue;
      const stopped = unanswered
        ? registry.stopUnanswered(sessionId)
        : registry.stop(sessionId, true);
      stopped.catch((error: unknown) => {
        console.error(`Could not stop the idle session ${sessionId}.`, error);
      });
    }
  };
  const timer = setInterval(guarded("Could not look for idle agents.", check), everyMs);
  timer.unref();
  return () => clearInterval(timer);
}
