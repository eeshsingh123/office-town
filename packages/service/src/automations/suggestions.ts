import type { AutomationFields, AutomationSuggestion } from "@office-town/contract";
import type { TeamContext } from "../team/members.ts";

// The answers a suggestion's question takes. Set it up comes from the Automations page, which
// saves the user's own version first.
export const SUGGESTION_ANSWERS = {
  create: "Create it",
  decline: "Don't create it",
  setUp: "Set it up with my changes",
} as const;

interface Kept extends AutomationSuggestion {
  sessionId: string;
}

// Schedules an agent proposed (D-146). Each waits as a question in Needs you and shows on the
// Automations page too; answering it in either place clears both. It lasts as long as its
// question, which a restart or its agent ending takes with it.
export class AutomationSuggestions {
  readonly #context: TeamContext;
  readonly #byId = new Map<string, Kept>();

  constructor(context: TeamContext) {
    this.#context = context;
  }

  add(
    id: string,
    from: { sessionId: string; agentId: string; taskId: string },
    automation: AutomationFields,
    why: string,
  ): void {
    this.#byId.set(id, { id, ...from, why, automation, createdAt: new Date().toISOString() });
  }

  remove(id: string): void {
    this.#byId.delete(id);
  }

  // Only those whose question still waits; the rest went with their agent.
  list(): AutomationSuggestion[] {
    const waiting = new Set(
      this.#context.store
        .listPendingRequests()
        .requests.map(({ event }) => event.payload.requestId),
    );
    const shown: AutomationSuggestion[] = [];
    for (const [id, { sessionId: _, ...suggestion }] of this.#byId) {
      if (waiting.has(id)) shown.push(suggestion);
      else this.#byId.delete(id);
    }
    return shown;
  }

  has(id: string): boolean {
    return this.list().some((suggestion) => suggestion.id === id);
  }

  // Answers its question as if from Needs you, so the agent hears it and both places clear.
  async answer(id: string, answer: string): Promise<void> {
    const kept = this.#byId.get(id);
    if (kept === undefined) return;
    await this.#context.registry.send(kept.sessionId, {
      type: "answerQuestion",
      requestId: id,
      answers: [{ questionId: "1", selected: [answer] }],
    });
  }
}
