import { comparable } from "./file-uses.ts";
import type { Trace, TraceAction, TraceItem } from "./trace.ts";

// A request the permission level let through only repeats the action beside it, and the level
// shows once, under the message box.
export function settledByLevel(item: TraceItem | undefined): boolean {
  if (item?.kind !== "request" || item.resolution === undefined) return false;
  return "answeredBy" in item.resolution && typeof item.resolution.answeredBy === "object";
}

// Single items, and runs of actions in the same plan step with the thoughts between them; a
// step's heading shows where its work begins.
type TraceBlock =
  | { kind: "item"; id: string }
  | { kind: "run"; ids: string[]; alone: boolean; stepId: string | undefined; showsStep: boolean };

const cache = new WeakMap<Trace["items"], { order: string[]; blocks: TraceBlock[] }>();

// What the user must see without opening a run: a result shown with its card (M8), a sub-agent,
// work handed over, and anything asked of them.
export function standsAlone(trace: Trace, action: TraceAction): boolean {
  return (
    (action.shows !== undefined && action.status === "completed") ||
    action.subAgent === true ||
    action.actionKind === "delegate" ||
    action.requestIds.some((id) => {
      const request = trace.items.get(id);
      if (request?.kind !== "request" || settledByLevel(request)) return false;
      return request.resolution === undefined || request.event.type !== "permission.requested";
    })
  );
}

// Items and order are replaced on every change, never edited, so their blocks are worked out once.
export function toBlocks(trace: Trace): TraceBlock[] {
  const cached = cache.get(trace.items);
  if (cached !== undefined && cached.order === trace.order) return cached.blocks;
  const blocks: TraceBlock[] = [];
  let shownStep: string | undefined;
  // The run still taking steps, and whether an action has named its plan step yet.
  let run: Extract<TraceBlock, { kind: "run" }> | undefined;
  let acted = false;
  for (const id of trace.order) {
    const item = trace.items.get(id);
    if (settledByLevel(item)) continue;
    if (item?.kind !== "action" && item?.kind !== "reasoning") {
      blocks.push({ kind: "item", id });
      run = undefined;
      continue;
    }
    const alone = item.kind === "action" && standsAlone(trace, item);
    const joins =
      run !== undefined &&
      !alone &&
      (item.kind === "reasoning" || !acted || run.stepId === item.planStepId);
    if (!joins || run === undefined) {
      run = { kind: "run", ids: [], alone, stepId: undefined, showsStep: false };
      acted = false;
      blocks.push(run);
    }
    run.ids.push(id);
    if (item.kind === "action" && !acted) {
      acted = true;
      run.stepId = item.planStepId;
      run.showsStep = item.planStepId !== shownStep;
      shownStep = item.planStepId ?? shownStep;
    }
    if (alone) run = undefined;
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
  fetch: ["read 1 page", "read # pages"],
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

// One line for a run of actions, such as "Read 2 files, edited build.py". A failed action did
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
    const first = actions.find((one) => one.actionKind === kind && one.status !== "failed");
    // Only one says more by its own words than by a count of one.
    if (seen.size === 1 && first !== undefined && (BY_PLACE.has(kind) || kind === "other")) {
      const title =
        first.words === undefined ? first.title : `${first.words.done} ${first.words.about}`;
      return title.charAt(0).toLowerCase() + title.slice(1);
    }
    return seen.size === 1 ? one : many.replace("#", String(seen.size));
  });
  if (failed > 0) parts.push(`${failed} failed`);
  const text = parts.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
