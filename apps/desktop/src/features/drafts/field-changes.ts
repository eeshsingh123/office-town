import type { DraftChange } from "./DraftHistory.tsx";

// A draft of one thing, such as the chief or an automation: each field it changed, in words.
export function fieldChanges<T>(
  before: T,
  after: T,
  fields: readonly (readonly [string, (value: T) => string])[],
): DraftChange[] {
  return fields.flatMap(([name, read]) =>
    read(before).trim() === read(after).trim()
      ? []
      : [{ kind: "changed" as const, text: `Changed the ${name}` }],
  );
}
