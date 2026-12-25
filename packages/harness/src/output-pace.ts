import type { SessionEventBody } from "@office-town/contract";

type Update = Extract<SessionEventBody, { type: "action.updated" }>["payload"];

interface Pace {
  savedAt: number;
  savedLength: number;
  waiting?: Update;
  timer?: NodeJS.Timeout;
}

const EVERY_MS = 250;
// The core keeps the last 4 KB of a long output with each update. Passing one on before that much is
// new leaves no gap between them, so an address printed early is always in one (task-files.ts).
const MOST_NEW_CHARS = 3_000;

// A command's running output comes whole with every new piece, and saving each one made every other
// agent wait. This passes on the latest a few times a second, and always the last.
export class OutputPace {
  readonly #pass: (update: Update) => void;
  readonly #actions = new Map<string, Pace>();

  constructor(pass: (update: Update) => void) {
    this.#pass = pass;
  }

  add(update: Update): void {
    const { actionId, output = "" } = update;
    const pace = this.#actions.get(actionId) ?? {
      savedAt: Number.NEGATIVE_INFINITY,
      savedLength: 0,
    };
    this.#actions.set(actionId, pace);
    pace.waiting = { ...pace.waiting, ...update };
    const left = pace.savedAt + EVERY_MS - performance.now();
    if (left <= 0 || Math.abs(output.length - pace.savedLength) >= MOST_NEW_CHARS) {
      this.#save(pace);
      return;
    }
    pace.timer ??= setTimeout(() => this.#save(pace), left);
  }

  // The action ended, so what still waits goes first.
  end(actionId: string): void {
    const pace = this.#actions.get(actionId);
    if (pace === undefined) return;
    this.#save(pace);
    this.#actions.delete(actionId);
  }

  endAll(): void {
    for (const actionId of [...this.#actions.keys()]) this.end(actionId);
  }

  #save(pace: Pace): void {
    clearTimeout(pace.timer);
    delete pace.timer;
    const { waiting } = pace;
    if (waiting === undefined) return;
    delete pace.waiting;
    pace.savedAt = performance.now();
    pace.savedLength = waiting.output?.length ?? pace.savedLength;
    this.#pass(waiting);
  }
}
