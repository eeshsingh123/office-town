import { fileChanges } from "../../trace/file-changes.ts";
import type { StepWords } from "../../trace/step-words.ts";
import { Fields, hasFields } from "../../ui/Fields.tsx";
import { FileDiff } from "./FileDiff.tsx";
import styles from "./StepInput.module.css";

export const commandOf = (input: unknown): string | undefined =>
  input !== null &&
  typeof input === "object" &&
  "command" in input &&
  typeof input.command === "string"
    ? input.command
    : undefined;

// What a step changes, runs or looks for, the same where it is asked about and where it was done.
// A step whose words already say it all shows nothing more.
export function StepInput({ input, words }: { input: unknown; words?: StepWords | undefined }) {
  const changes = fileChanges(input);
  if (changes.length > 0) {
    return changes.map((change, index) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: one step can change a file twice
      <FileDiff key={index} change={change} />
    ));
  }
  const command = commandOf(input);
  if (command !== undefined && command === words?.about) return null;
  if (command !== undefined) return <pre className={styles.command}>{command}</pre>;
  if (words !== undefined && Object.keys(input ?? {}).length === 1) return null;
  if (typeof input === "string" && input !== "")
    return <pre className={styles.command}>{input}</pre>;
  return hasFields(input) ? <Fields value={input} /> : null;
}
