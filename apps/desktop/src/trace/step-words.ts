import type { ActionKind } from "@office-town/contract";
import { fileChanges } from "./file-changes.ts";

// A step in plain words: "Edited", "Editing" or "Wants to edit", then what it is about.
export interface StepWords {
  done: string;
  now: string;
  asks: string;
  about: string;
  // A command, a file or a search, set apart from the words around it.
  code: boolean;
}

type Fields = Record<string, unknown>;

const LONGEST = 120;

const VERBS = {
  edit: ["Edited", "Editing", "Wants to edit"],
  write: ["Wrote", "Writing", "Wants to write"],
  delete: ["Deleted", "Deleting", "Wants to delete"],
  move: ["Moved", "Moving", "Wants to move"],
  read: ["Read", "Reading", "Wants to read"],
  search: ["Searched for", "Searching for", "Wants to search for"],
  run: ["Ran", "Running", "Wants to run"],
  open: ["Read", "Reading", "Wants to open"],
  web: ["Searched the web for", "Searching the web for", "Wants to search the web for"],
} as const;

function words(verb: keyof typeof VERBS, about: string, code = true): StepWords {
  const [done, now, asks] = VERBS[verb];
  return { done, now, asks, about, code };
}

export const fileName = (path: string): string =>
  path
    .replace(/[\\/]+$/, "")
    .split(/[\\/]/)
    .at(-1) || path;

function text(fields: Fields, ...names: string[]): string | undefined {
  for (const name of names) {
    const value = fields[name];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

function firstLine(value: string): string {
  const line = value.split("\n")[0] ?? "";
  return line.length > LONGEST ? `${line.slice(0, LONGEST)}…` : line;
}

function files(paths: readonly string[]): string {
  const [first, ...rest] = paths;
  if (first === undefined) return "";
  return rest.length === 0 ? fileName(first) : `${fileName(first)} and ${rest.length} more`;
}

const FILE_VERBS = { edited: "edit", written: "write", deleted: "delete" } as const;
const PLACES = ["file_path", "filePath", "filepath", "path", "notebook_path"];

// Read from the step's input, which every CLI fills in, as their own titles are tool names such
// as "write" or "Bash: npm test". None where the input says nothing known.
export function stepWords(
  kind: ActionKind | undefined,
  input: unknown,
  locations: readonly string[] = [],
): StepWords | undefined {
  const fields = input !== null && typeof input === "object" ? (input as Fields) : {};
  const changes = kind === undefined || kind === "edit" ? fileChanges(input) : [];
  const [change] = changes;
  if (change !== undefined) {
    const same = changes.every((one) => one.how === change.how);
    return words(same ? FILE_VERBS[change.how] : "edit", files(changes.map((one) => one.path)));
  }
  const command = text(fields, "command");
  if (command !== undefined && (kind === undefined || kind === "execute")) {
    return words("run", firstLine(command));
  }
  const url = text(fields, "url");
  if (url !== undefined) return words("open", URL.canParse(url) ? new URL(url).host : url);
  const place = text(fields, ...PLACES) ?? locations[0];
  switch (kind) {
    case "read":
    case "edit":
    case "delete":
    case "move":
      return place === undefined ? undefined : words(kind, fileName(place));
    case "search": {
      const pattern = text(fields, "pattern", "query", "regex");
      return pattern === undefined ? undefined : words("search", firstLine(pattern));
    }
    case "fetch": {
      const query = text(fields, "query");
      return query === undefined ? undefined : words("web", firstLine(query), false);
    }
    default:
      return undefined;
  }
}
