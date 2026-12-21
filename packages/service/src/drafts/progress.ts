import type { Change, DraftStep } from "@office-town/contract";

// A step as the model reports it: what it says while waiting, while working and once done.
export interface StepNames {
  todo: string;
  now: string;
  done: string;
}

// For a draft of one thing, such as the chief or an automation.
export const SHORT_STEPS: readonly StepNames[] = [
  {
    todo: "Understand the request",
    now: "Understanding the request",
    done: "Understood the request",
  },
  { todo: "Write the draft", now: "Writing the draft", done: "Wrote the draft" },
];

// Told to the model, so the user sees each step as it is finished.
export function stepsAsk(steps: readonly StepNames[]): string {
  const list = steps.map((step, index) => `${index + 1}. ${step.todo}.`).join(" ");
  return `Work in these steps: ${list} As you finish each one, write a line \`STEP n: a few plain words on what you settled\`. Then write the JSON object, with nothing after it.`;
}

type Listener = (change: Change) => void;

// Drafts run outside any task, so their progress goes straight to whoever follows the stream.
const listeners = new Set<Listener>();
const stoppers = new Map<string, () => void>();

export function followDrafts(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function stopDraft(draftId: string): void {
  stoppers.get(draftId)?.();
}

export function holdDraft(draftId: string, stop: () => void): () => void {
  stoppers.set(draftId, stop);
  return () => stoppers.delete(draftId);
}

// The model writes "STEP n: what it settled" as it finishes each step, before its JSON (D-156).
const STEP_LINE = /^\s*STEP\s+(\d+)\s*:\s*(.*)$/gim;

export function stepsOf(text: string, names: readonly StepNames[]): DraftStep[] {
  const settled = new Map<number, string>();
  for (const [, number, detail] of text.matchAll(STEP_LINE)) {
    settled.set(Number(number) - 1, (detail ?? "").trim());
  }
  const reached = settled.size === 0 ? 0 : Math.max(...settled.keys()) + 1;
  return names.map((name, index) => {
    if (index < reached) {
      const detail = settled.get(index);
      return { title: name.done, ...(detail ? { detail } : {}), state: "done" as const };
    }
    return index === reached
      ? { title: name.now, state: "now" as const }
      : { title: name.todo, state: "todo" as const };
  });
}

// The JSON comes after the step lines, which are left out before it is read.
export const withoutSteps = (text: string) => text.replace(STEP_LINE, "");

const EVERY_MS = 250;

// At most a few a second: thinking arrives a few words at a time.
export function progressPublisher(draftId: string, names: readonly StepNames[]) {
  let text = "";
  let thinking = "";
  let timer: ReturnType<typeof setTimeout> | undefined;
  const publish = () => {
    timer = undefined;
    const change: Change = {
      type: "draft.progress",
      progress: { draftId, steps: stepsOf(text, names), thinking },
    };
    for (const listener of listeners) listener(change);
  };
  const soon = () => {
    timer ??= setTimeout(publish, EVERY_MS);
  };
  publish();
  return {
    text: (more: string) => {
      text += more;
      soon();
    },
    thinking: (more: string) => {
      thinking += more;
      soon();
    },
    end: () => {
      if (timer !== undefined) clearTimeout(timer);
    },
  };
}
