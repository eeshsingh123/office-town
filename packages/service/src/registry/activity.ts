import { type SessionEvent, teamToolServer } from "@office-town/contract";
import type { SessionRegistry } from "./session-registry.ts";

export interface Activity {
  turnOpen: boolean;
  // Sent a message between turns, and no turn began on it yet.
  unanswered: boolean;
  // A worker's result.
  lastMessage: string | undefined;
  // What went wrong in this turn, for whoever has to deal with it.
  lastError: string | undefined;
  lastActive: number;
  // The agent's own sub-agents still at work, by the action that started each, with its title. A
  // team tool is the core's own and ends at once; a sub-agent's own ones end with it.
  subAgents: Map<string, string>;
  // Its CLI starts a turn of its own once a sub-agent that outlived the turn ends.
  wakes: boolean;
}

const isSubAgent = (event: Extract<SessionEvent, { type: "action.started" }>) =>
  event.payload.kind === "delegate" &&
  event.payload.parentActionId === undefined &&
  event.payload.tool?.server !== teamToolServer;

export class SessionActivity {
  readonly #sessions = new Map<string, Activity>();

  constructor(registry: SessionRegistry) {
    registry.subscribe(({ event }) => {
      if (event.type === "session.ended") {
        // Every listener reads the session as it last was before it is forgotten.
        queueMicrotask(() => this.#sessions.delete(event.sessionId));
        return;
      }
      // Added after the session ended; not activity.
      if (!registry.isRunning(event.sessionId)) return;
      const activity = this.#sessions.get(event.sessionId) ?? {
        turnOpen: false,
        unanswered: false,
        lastMessage: undefined,
        lastError: undefined,
        lastActive: Date.now(),
        subAgents: new Map<string, string>(),
        wakes: false,
      };
      activity.lastActive = Date.now();
      if (event.type === "session.started") {
        activity.wakes = event.payload.subAgents?.wakes ?? false;
      } else if (event.type === "action.started" && isSubAgent(event)) {
        activity.subAgents.set(event.payload.actionId, event.payload.title);
      } else if (event.type === "action.ended") {
        activity.subAgents.delete(event.payload.actionId);
      } else if (event.type === "turn.started") {
        activity.turnOpen = true;
        activity.unanswered = false;
        activity.lastMessage = undefined;
        activity.lastError = undefined;
      } else if (event.type === "error") {
        activity.lastError = event.payload.message;
      } else if (event.type === "turn.ended") {
        activity.turnOpen = false;
      } else if (event.type === "message" && event.payload.role === "user") {
        activity.unanswered = !activity.turnOpen;
      } else if (
        event.type === "message" &&
        event.payload.role === "assistant" &&
        event.payload.parentActionId === undefined
      ) {
        activity.unanswered = false;
        activity.lastMessage = event.payload.text;
      }
      this.#sessions.set(event.sessionId, activity);
    });
  }

  of(sessionId: string): Activity | undefined {
    return this.#sessions.get(sessionId);
  }

  entries(): IterableIterator<[string, Activity]> {
    return this.#sessions.entries();
  }
}
