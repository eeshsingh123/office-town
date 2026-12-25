import { randomUUID } from "node:crypto";
import type { SessionCommand, SessionEvent, SessionEventBody } from "@office-town/contract";
import type {
  CoreReport,
  LaunchExtras,
  LineListener,
  Session,
  SessionListener,
} from "@office-town/harness";

export const FAILED_START: SessionEventBody[] = [
  { type: "session.ended", payload: { reason: "failed", exitCode: null } },
];

// Stands in for a harness session: the test plays the harness's part through `emit` and `line`.
export class FakeSession implements Session {
  readonly id = randomUUID();
  readonly capabilities = {
    reasoning: false,
    plan: false,
    effort: false,
    modelList: false,
    resume: true,
    usageLimits: false,
    images: false,
    isolation: "none" as const,
    subAgents: { steps: false, wakes: false },
  };
  readonly sent: SessionCommand[] = [];
  readonly extras: LaunchExtras;
  readonly #listeners = new Set<SessionListener>();
  readonly #lineListeners = new Set<LineListener>();
  #sequence = 0;

  readonly #insteadOfStart: SessionEventBody[] | undefined;

  constructor(extras: LaunchExtras = {}, insteadOfStart?: SessionEventBody[]) {
    this.extras = extras;
    this.#insteadOfStart = insteadOfStart;
  }

  async send(command: SessionCommand): Promise<void> {
    this.sent.push(command);
    if (command.type === "start" && this.#insteadOfStart !== undefined) {
      for (const event of this.#insteadOfStart) this.emit(event);
    } else if (command.type === "start") {
      this.emit({ type: "session.started", payload: { harnessSessionId: `harness-${this.id}` } });
    }
    // The harness's session stores every prompt it sends as a user message.
    if (command.type === "prompt") {
      const { text, origin, attachments = [] } = command;
      const sent = attachments.map(({ id, kind, name, path, reference }) => ({
        id,
        kind,
        name,
        path,
        ...(reference ? { reference } : {}),
      }));
      this.emit({
        type: "message",
        payload: {
          role: "user",
          text,
          ...(origin ? { origin } : {}),
          ...(sent.length > 0 ? { attachments: sent } : {}),
        },
      });
    }
    if (command.type === "answerPermission") {
      const { requestId, optionId, answeredBy } = command;
      this.emit({
        type: "permission.resolved",
        payload: { requestId, outcome: "allowed", optionId, ...(answeredBy ? { answeredBy } : {}) },
      });
    }
    if (command.type === "interrupt") {
      this.emit({ type: "turn.ended", payload: { turnId: "turn", outcome: "interrupted" } });
    }
    if (command.type === "stop" && command.unanswered) {
      this.emit({ type: "error", payload: { message: "Fake did not answer.", fatal: true } });
      this.emit({
        type: "session.ended",
        payload: { reason: "failed", exitCode: null, unanswered: true },
      });
    } else if (command.type === "stop") {
      this.emit({
        type: "session.ended",
        payload: command.idle
          ? { reason: "exited", exitCode: 0, idle: true }
          : { reason: "stopped", exitCode: 0 },
      });
    }
  }

  report(body: CoreReport): void {
    this.emit(body);
  }

  subscribe(listener: SessionListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  subscribeLines(listener: LineListener): () => void {
    this.#lineListeners.add(listener);
    return () => this.#lineListeners.delete(listener);
  }

  emit(body: SessionEventBody): void {
    this.#sequence += 1;
    const timestamp = new Date().toISOString();
    const event = { id: randomUUID(), sessionId: this.id, sequence: this.#sequence, timestamp };
    for (const listener of this.#listeners) listener({ ...event, ...body } as SessionEvent);
  }

  line(text: string, partial = false): void {
    for (const listener of this.#lineListeners) listener({ direction: "in", text, partial });
  }
}
