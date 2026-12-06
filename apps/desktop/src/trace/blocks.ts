import { comparable } from "./file-uses.ts";
import type { Trace, TraceAction, TraceItem } from "./trace.ts";

// A request the permission level let through only repeats the action beside it, and the level
// shows once, under the message box.
export function settledByLevel(item: TraceItem | undefined): boolean {
  if (item?.kind !== "request" || item.resolution === undefined) return false;
  return "answeredBy" in item.resolution && typeof item.resolution.answeredBy === "object";
}

// Single items, and runs of actions in the same plan step; a step's heading shows where its work begins.
export type TraceBlock =
  | { kind: "item"; id: string }
  | { kind: "actions"; ids: string[]; stepId: string | undefined; showsStep: boolean };

const cache = new WeakMap<Trace["items"], { order: string[]; blocks: TraceBlock[] }>();

// Items and order are replaced on every change, never edited, so their blocks are worked out once.
export function toBlocks(trace: Trace): TraceBlock[] {
  const cached = cache.get(trace.items);
  if (cached !== undefined && cached.order === trace.order) return cached.blocks;
  const blocks: TraceBlock[] = [];
  let shownStep: string | undefined;
  // A result an agent showed stands alone with its card, never folded into a run (M8), and so
  // does a sub-agent's.
  let shut = false;
  for (const id of trace.order) {
    const item = trace.items.get(id);
    if (settledByLevel(item)) continue;
    if (item?.kind !== "action") {
      blocks.push({ kind: "item", id });
      continue;
    }
    const alone =
      (item.shows !== undefined && item.status === "completed") || item.subAgent === true;
    const last = blocks.at(-1);
    if (!alone && !shut && last?.kind === "actions" && last.stepId === item.planStepId) {
      last.ids.push(id);
      continue;
    }
    const stepId = item.planStepId;
    blocks.push({ kind: "actions", ids: [id], stepId, showsStep: stepId !== shownStep });
    shownStep = stepId ?? shownStep;
    shut = alone;
  }
  cache.set(trace.items, { order: trace.order, blocks });
  return blocks;
}

const PHRASES: Record<TraceAction["actionKind"], [string, string]> = {
  read: ["read 1 file", "read # files"],
  edit: ["edited 1 file", "edited # files"],
  delete: ["deleted 1 file", "deleted # files"],
  move: ["moved 1 file", "moved # files"],
  search: ["searched once", "searched # times"],
  execute: ["ran 1 command", "ran # commands"],
  fetch: ["fetched 1 page", "fetched # pages"],
  think: ["thought once", "thought # times"],
  delegate: ["delegated 1 task", "delegated # tasks"],
  other: ["used a tool once", "used tools # times"],
};

// These phrases count files or pages, so one touched many times counts once.
const BY_PLACE = new Set<TraceAction["actionKind"]>(["read", "edit", "delete", "move", "fetch"]);

// What one action adds to its phrase's count. A call that names no place counts alone.
function placesOf(action: TraceAction): string[] {
  const locations = action.locations ?? [];
  if (!BY_PLACE.has(action.actionKind) || locations.length === 0) return [`\0${action.id}`];
  // A move may name where the file goes too; the file moved is the first.
  const named = action.actionKind === "move" ? locations.slice(0, 1) : locations;
  return named.map(comparable);
}

// One line for a run of actions, such as "Read 2 files, ran 1 command". A failed action did
// not do its work, so it is counted apart.
export function describeActions(actions: readonly TraceAction[]): string {
  const places = new Map<TraceAction["actionKind"], Set<string>>();
  let failed = 0;
  for (const action of actions) {
    if (action.status === "failed") {
      failed += 1;
      continue;
    }
    const seen = places.get(action.actionKind) ?? new Set<string>();
    for (const place of placesOf(action)) seen.add(place);
    places.set(action.actionKind, seen);
  }
  const parts = [...places].map(([kind, seen]) => {
    const [one, many] = PHRASES[kind];
    return seen.size === 1 ? one : many.replace("#", String(seen.size));
  });
  if (failed > 0) parts.push(`${failed} failed`);
  const text = parts.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
