import { FilePen, FilePlus, FileX } from "lucide-react";
import { memo, useMemo, useState } from "react";
import { type DiffLine, type FileChange, patchLines } from "../../trace/file-changes.ts";
import { fileName } from "../../trace/step-words.ts";
import styles from "./FileDiff.module.css";

const ICONS = { edited: FilePen, written: FilePlus, deleted: FileX };
const MARKS: Record<DiffLine["kind"], string> = { added: "+", removed: "−", same: "", gap: "" };
const FIRST_LINES = 16;
// Drawn at once when opened; a longer file is read in its own viewer.
const MOST_LINES = 1500;

export function ChangeCount({ added, removed }: { added: number; removed: number }) {
  if (added === 0 && removed === 0) return null;
  return (
    <span
      className={styles.count}
      role="img"
      aria-label={`${added} lines added, ${removed} removed`}
    >
      {added === 0 ? null : <span className={styles.plus}>+{added}</span>}
      {removed === 0 ? null : <span className={styles.minus}>−{removed}</span>}
    </span>
  );
}

function Text({ line }: { line: DiffLine }) {
  if (line.changed === undefined) return line.text;
  const [from, to] = line.changed;
  return (
    <>
      {line.text.slice(0, from)}
      <mark className={styles.changed}>{line.text.slice(from, to)}</mark>
      {line.text.slice(to)}
    </>
  );
}

function Line({ line }: { line: DiffLine }) {
  if (line.kind === "gap") return <div className={styles.gap}>⋯</div>;
  return (
    <div className={styles.line} data-kind={line.kind}>
      <span className={styles.mark}>{MARKS[line.kind]}</span>
      <code>
        <Text line={line} />
      </code>
    </div>
  );
}

// One file's Git diff as lines alone, for a page that already names the file.
export const PatchLines = memo(function PatchLines({ patch }: { patch: string }) {
  const lines = useMemo(() => patchLines(patch), [patch]);
  return (
    <div className={styles.plain}>
      {lines.map((line, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a line's place is its identity
        <Line key={index} line={line} />
      ))}
    </div>
  );
});

// One file's change: lines taken out in red, lines put in in green.
export const FileDiff = memo(function FileDiff({ change }: { change: FileChange }) {
  const [all, setAll] = useState(false);
  const Icon = ICONS[change.how];
  const name = fileName(change.path);
  const folder = change.path.slice(0, -name.length).replace(/[\\/]+$/, "");
  // A few lines more are shown rather than hidden behind a button.
  const long = change.lines.length > FIRST_LINES + 4;
  const lines = change.lines.slice(0, all ? MOST_LINES : long ? FIRST_LINES : undefined);
  return (
    <figure className={styles.file}>
      <figcaption className={styles.head} title={change.path}>
        <Icon size={14} aria-hidden />
        <span className={styles.name}>{name}</span>
        <span className={styles.folder}>{folder}</span>
        <ChangeCount added={change.added} removed={change.removed} />
      </figcaption>
      {lines.length === 0 ? null : (
        <div className={styles.lines} data-all={all}>
          {lines.map((line, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a line's place is its identity
            <Line key={index} line={line} />
          ))}
          {all && change.lines.length > MOST_LINES ? (
            <div className={styles.gap}>
              {change.lines.length - MOST_LINES} more lines are in the file
            </div>
          ) : null}
        </div>
      )}
      {long ? (
        <button
          type="button"
          className={styles.more}
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? "Show less" : `Show all ${change.lines.length} lines`}
        </button>
      ) : null}
    </figure>
  );
});
