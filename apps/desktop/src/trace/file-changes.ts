export interface DiffLine {
  kind: "same" | "added" | "removed" | "gap";
  text: string;
  // The part of the line that differs from the one it replaces.
  changed?: [from: number, to: number];
}

export interface FileChange {
  path: string;
  how: "edited" | "written" | "deleted";
  lines: DiffLine[];
  added: number;
  removed: number;
}

type Fields = Record<string, unknown>;

// Unchanged lines kept around a change.
const CONTEXT = 3;
// Lines before times lines after. Past it the middle shows as one block out and one block in,
// since matching line by line grows with both.
const MOST_COMPARED = 400_000;

const isFields = (value: unknown): value is Fields => value !== null && typeof value === "object";

function textOf(fields: Fields, names: readonly string[]): string | undefined {
  for (const name of names) {
    const value = fields[name];
    if (typeof value === "string") return value;
  }
  return undefined;
}

// Every CLI names the same few things its own way.
const PATH = ["file_path", "filePath", "filepath", "path", "notebook_path"];
const BEFORE = ["old_string", "oldString", "old_str", "oldText"];
const AFTER = ["new_string", "newString", "new_str", "newText"];
const WHOLE = ["content", "file_text"];

const linesOf = (text: string): string[] => {
  if (text === "") return [];
  const lines = text.replaceAll("\r\n", "\n").split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines;
};

const as = (kind: DiffLine["kind"], lines: readonly string[]): DiffLine[] =>
  lines.map((text) => ({ kind, text }));

// The longest run of lines both sides share, walked back into one list.
function compare(before: readonly string[], after: readonly string[]): DiffLine[] {
  if (before.length * after.length > MOST_COMPARED) {
    return [...as("removed", before), ...as("added", after)];
  }
  const width = after.length + 1;
  const shared = new Uint32Array((before.length + 1) * width);
  const at = (row: number, column: number) => shared[row * width + column] ?? 0;
  for (let row = before.length - 1; row >= 0; row -= 1) {
    for (let column = after.length - 1; column >= 0; column -= 1) {
      shared[row * width + column] =
        before[row] === after[column]
          ? at(row + 1, column + 1) + 1
          : Math.max(at(row + 1, column), at(row, column + 1));
    }
  }
  const lines: DiffLine[] = [];
  let row = 0;
  let column = 0;
  while (row < before.length || column < after.length) {
    const [old, fresh] = [before[row], after[column]];
    if (old !== undefined && old === fresh) {
      lines.push({ kind: "same", text: old });
      row += 1;
      column += 1;
    } else if (
      fresh === undefined ||
      (old !== undefined && at(row + 1, column) >= at(row, column + 1))
    ) {
      lines.push({ kind: "removed", text: old ?? "" });
      row += 1;
    } else {
      lines.push({ kind: "added", text: fresh });
      column += 1;
    }
  }
  return lines;
}

function diffOf(oldText: string, newText: string): DiffLine[] {
  const [before, after] = [linesOf(oldText), linesOf(newText)];
  const most = Math.min(before.length, after.length);
  let start = 0;
  while (start < most && before[start] === after[start]) start += 1;
  let end = 0;
  while (end < most - start && before.at(-1 - end) === after.at(-1 - end)) end += 1;
  return [
    ...as("same", before.slice(0, start)),
    ...compare(before.slice(start, before.length - end), after.slice(start, after.length - end)),
    ...as("same", before.slice(before.length - end)),
  ];
}

// Long unchanged stretches fold into a gap.
function trimmed(lines: readonly DiffLine[]): DiffLine[] {
  const near = new Set<number>();
  lines.forEach((line, index) => {
    if (line.kind === "same" || line.kind === "gap") return;
    for (let step = -CONTEXT; step <= CONTEXT; step += 1) near.add(index + step);
  });
  return lines.flatMap((line, index) => {
    if (line.kind !== "same" || near.has(index)) return [line];
    return index === 0 || near.has(index - 1) ? [{ kind: "gap", text: "" } as const] : [];
  });
}

function changedPart(before: string, after: string): Pick<DiffLine, "changed">[] {
  const most = Math.min(before.length, after.length);
  let start = 0;
  while (start < most && before[start] === after[start]) start += 1;
  let end = 0;
  while (end < most - start && before.at(-1 - end) === after.at(-1 - end)) end += 1;
  // Two lines with little in common read better without a part picked out.
  if (start + end < Math.max(before.length, after.length) / 3) return [{}, {}];
  return [{ changed: [start, before.length - end] }, { changed: [start, after.length - end] }];
}

// Lines out, then as many lines in, are the same lines rewritten.
function withChangedParts(lines: DiffLine[]): DiffLine[] {
  let index = 0;
  while (index < lines.length) {
    const from = index;
    while (lines[index]?.kind === "removed") index += 1;
    const removed = index - from;
    while (lines[index]?.kind === "added") index += 1;
    if (removed > 0 && index - from === removed * 2) {
      for (let line = from; line < from + removed; line += 1) {
        const [old, fresh] = [lines[line], lines[line + removed]];
        if (old === undefined || fresh === undefined) continue;
        const [oldPart, freshPart] = changedPart(old.text, fresh.text);
        lines[line] = { ...old, ...oldPart };
        lines[line + removed] = { ...fresh, ...freshPart };
      }
    }
    if (index === from) index += 1;
  }
  return lines;
}

function changeOf(path: string, how: FileChange["how"], lines: readonly DiffLine[]): FileChange {
  return {
    path,
    how,
    lines: withChangedParts(trimmed(lines)),
    added: lines.filter((line) => line.kind === "added").length,
    removed: lines.filter((line) => line.kind === "removed").length,
  };
}

const MARKS: Record<string, DiffLine["kind"]> = { "+": "added", "-": "removed", " ": "same" };

function unified(diff: string): DiffLine[] {
  const all = linesOf(diff);
  // What comes before the first "@@" only names the file.
  const from = Math.max(
    0,
    all.findIndex((line) => line.startsWith("@@")),
  );
  const lines: DiffLine[] = [];
  for (const line of all.slice(from)) {
    if (line.startsWith("@@")) {
      if (lines.length > 0) lines.push({ kind: "gap", text: "" });
      continue;
    }
    // "\\ No newline at end of file" is no line of the file.
    if (line.startsWith("\\")) continue;
    lines.push({ kind: MARKS[line[0] ?? " "] ?? "same", text: line.slice(1) });
  }
  return lines;
}

// The lines of a Git diff of one file, as an edit step shows them.
export const patchLines = (diff: string): DiffLine[] => withChangedParts(unified(diff));

// Codex sends a new or deleted file's text as it is, and an edit as a unified diff.
function codexChange(change: unknown): FileChange[] {
  if (!isFields(change) || typeof change.path !== "string") return [];
  const diff = typeof change.diff === "string" ? change.diff : "";
  const type = isFields(change.kind) ? change.kind.type : change.kind;
  if (type !== "add" && type !== "delete") {
    return [changeOf(change.path, "edited", unified(diff))];
  }
  const kind = type === "add" ? "added" : "removed";
  const mark = type === "add" ? "+" : "-";
  const lines = linesOf(diff);
  const marked = lines.length > 0 && lines.every((line) => line.startsWith(mark));
  return [
    changeOf(
      change.path,
      type === "add" ? "written" : "deleted",
      as(kind, marked ? lines.map((line) => line.slice(1)) : lines),
    ),
  ];
}

function edits(fields: Fields): DiffLine[] | undefined {
  const [before, after] = [textOf(fields, BEFORE), textOf(fields, AFTER)];
  if (before === undefined && after === undefined) return undefined;
  return diffOf(before ?? "", after ?? "");
}

function read(input: unknown): FileChange[] {
  if (!isFields(input)) return [];
  if (Array.isArray(input.changes)) return input.changes.flatMap(codexChange);
  const path = textOf(input, PATH);
  if (path === undefined) return [];
  if (typeof input.diff === "string") return [changeOf(path, "edited", unified(input.diff))];
  if (Array.isArray(input.edits)) {
    const parts = input.edits.flatMap((edit) => (isFields(edit) ? [edits(edit) ?? []] : []));
    const lines = parts.flatMap((part, index) =>
      index === 0 ? part : [{ kind: "gap", text: "" } as const, ...part],
    );
    return lines.length === 0 ? [] : [changeOf(path, "edited", lines)];
  }
  const edited = edits(input);
  if (edited !== undefined) return [changeOf(path, "edited", edited)];
  const whole = textOf(input, WHOLE);
  return whole === undefined ? [] : [changeOf(path, "written", as("added", linesOf(whole)))];
}

const cache = new WeakMap<object, FileChange[]>();

// What an edit's input says it takes out and puts in, whichever CLI made it. An action keeps the
// same input for good, so each is read once.
export function fileChanges(input: unknown): FileChange[] {
  if (!isFields(input)) return [];
  const cached = cache.get(input);
  if (cached !== undefined) return cached;
  const changes = read(input);
  cache.set(input, changes);
  return changes;
}
