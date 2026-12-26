import {
  type PlanPiece,
  onTab as statusOnTab,
  type TaskRecord,
  type TaskStatus,
  type TaskTab,
  taskStatus,
  teamKey,
} from "@office-town/contract";
import { type Agent, agentsInTask, stateOf, taskStateOf } from "../../store/agents.ts";
import type { AppState } from "../../store/app-store.ts";
import { progressOf, stageOf } from "../../trace/progress.ts";
import type { Trace } from "../../trace/trace.ts";
import { taskName } from "../../ui/format.ts";
import { requestSummary } from "../requests/summary.ts";
import { goalCount } from "../task/goal-progress.ts";

export type RowStatus = TaskStatus;
export type Tab = TaskTab;
export type GroupBy = "team" | "status" | "day";
export type Started = "any" | "today" | "week" | "older";
// "chief", "solo" or a department id.
type TeamKey = string;

const STATUS_ORDER: RowStatus[] = [
  "needs",
  "working",
  "queued",
  "review",
  "failed",
  "stopped",
  "done",
];

export const STATUS_LABELS: Record<RowStatus, string> = {
  needs: "Needs you",
  working: "Working",
  queued: "Queued",
  review: "To review",
  done: "Done",
  failed: "Failed",
  stopped: "Stopped",
};

// Working with no new step, action or message for this long is flagged as stuck.
const STUCK_AFTER_MS = 60 * 60 * 1000;

export interface Line {
  text: string;
  tone: "quiet" | "ask" | "error";
}

export interface Item {
  // A task id, or a piece id for a piece not started yet.
  id: string;
  task: TaskRecord | undefined;
  title: string;
  status: RowStatus;
  team: TeamKey;
  agents: Agent[];
  line: Line | undefined;
  progress: { done: number; total: number; unit: "steps" | "parts" | "milestones" } | undefined;
  createdAt: string;
  activityAt: string;
  stuck: boolean;
  workspaceId: string | undefined;
  // The chief's goal this is a part of.
  goalId: string | undefined;
  // Parts of a chief's goal, in plan order.
  parts: Item[];
  // Where the user answers, when a part asks rather than the goal.
  answerTaskId: string | undefined;
}

type Known = Pick<
  AppState,
  | "tasks"
  | "sessions"
  | "agents"
  | "departments"
  | "pieces"
  | "waiting"
  | "traces"
  | "chiefId"
  | "milestones"
>;

const OPEN_PIECE = new Set<PlanPiece["status"]>(["waiting", "queued", "working"]);
// By the items, which a batch of text fragments leaves as they were.
const activityCache = new WeakMap<Trace["items"], string>();

// The newest moment anything happened in a trace.
function lastActivity(trace: Trace): string {
  const cached = activityCache.get(trace.items);
  if (cached !== undefined) return cached;
  let latest = "";
  for (const item of trace.items.values()) {
    const at =
      item.kind === "action"
        ? (item.endedAt ?? item.startedAt)
        : item.kind === "message"
          ? item.at
          : "";
    if (at > latest) latest = at;
  }
  activityCache.set(trace.items, latest);
  return latest;
}

export function teamOf(
  task: TaskRecord,
  known: Pick<Known, "chiefId" | "agents" | "departments">,
): TeamKey {
  const leadDepartmentId = known.agents[task.leadAgentId ?? ""]?.departmentId;
  return teamKey(
    {
      isPart: task.parentTaskId !== undefined,
      isGroup: task.workerAgentIds !== undefined,
      leadAgentId: task.leadAgentId,
      leadDepartmentId:
        leadDepartmentId !== undefined && known.departments[leadDepartmentId] !== undefined
          ? leadDepartmentId
          : undefined,
      departmentId: task.departmentId,
    },
    known.chiefId,
  );
}

function statusOf(task: TaskRecord, agents: Agent[], known: Known, waiting: Set<string>) {
  const agentState = taskStateOf(agents, known.traces, waiting);
  const openPieces = Object.values(known.pieces).some(
    (piece) => piece.taskId === task.id && OPEN_PIECE.has(piece.status),
  );
  const facts = {
    state: task.state,
    reviewed: task.reviewedAt !== undefined,
    isPart: task.parentTaskId !== undefined,
    openPieces,
  };
  return taskStatus(facts, agentState);
}

// One task's status, the same one its row shows: for its menu, its chat and its Board card.
export function statusOfTask(known: Known, taskId: string): RowStatus | undefined {
  const task = known.tasks[taskId]?.task;
  if (task === undefined) return undefined;
  const waiting = new Set(Object.values(known.waiting).map(({ event }) => event.sessionId));
  return statusOf(task, agentsInTask(known, taskId), known, waiting);
}

// The step the busiest agent is on, else what it is doing right now.
function workLine(agents: Agent[], known: Known): Line | undefined {
  for (const agent of agents) {
    const trace = known.traces[agent.latest.id];
    const stage = stageOf(stateOf(agent, known.traces, false), trace);
    if (stage !== undefined) return { text: stage, tone: "quiet" };
    if (trace === undefined) continue;
    const progress = progressOf(trace);
    if (progress.step !== undefined) {
      const text = `Step ${progress.step.number} of ${progress.stepCount}: ${progress.step.title}`;
      return { text, tone: "quiet" };
    }
    if (progress.current !== undefined) return { text: progress.current.title, tone: "quiet" };
  }
  return undefined;
}

function progressFor(taskId: string, agents: Agent[], known: Known): Item["progress"] {
  const count = goalCount(known.milestones, taskId);
  if (count !== undefined) return { done: count.done, total: count.all, unit: "milestones" };
  const lead = agents[0];
  const trace = lead === undefined ? undefined : known.traces[lead.latest.id];
  if (trace === undefined || trace.plan.length === 0) return undefined;
  const progress = progressOf(trace);
  return { done: progress.stepsDone, total: progress.stepCount, unit: "steps" };
}

function askLine(agents: Agent[], known: Known): Line | undefined {
  const sessions = new Set(agents.map((agent) => agent.latest.id));
  const ask = Object.values(known.waiting).find(({ event }) => sessions.has(event.sessionId));
  return ask === undefined ? undefined : { text: requestSummary(ask.event), tone: "ask" };
}

function departmentName(known: Known, id: string | undefined): string {
  return id === undefined ? "Its department" : (known.departments[id]?.name ?? "Its department");
}

function taskItem(task: TaskRecord, known: Known, waiting: Set<string>, now: number): Item {
  const agents = agentsInTask(known, task.id);
  const status = statusOf(task, agents, known, waiting);
  const sessions = (known.tasks[task.id]?.sessionIds ?? []).flatMap(
    (id) => known.sessions[id] ?? [],
  );
  const traced = sessions.flatMap((session) => {
    const trace = known.traces[session.id];
    return trace === undefined ? [] : [lastActivity(trace)];
  });
  const times = [task.createdAt, ...traced];
  for (const session of sessions) times.push(session.endedAt ?? session.createdAt);
  const activityAt = times.reduce((latest, at) => (at > latest ? at : latest));
  const interrupted = agents[0]?.latest.status === "interrupted";

  let line: Line | undefined;
  if (status === "needs") line = askLine(agents, known);
  else if (status === "working") line = workLine(agents, known);
  else if (status === "queued") {
    line = {
      text: `Waiting for ${departmentName(known, task.departmentId)} to be free`,
      tone: "quiet",
    };
  } else if (status === "stopped" && interrupted) {
    line = { text: "Stopped when the app closed", tone: "quiet" };
  }

  return {
    id: task.id,
    task,
    title: taskName(task),
    status,
    team: teamOf(task, known),
    agents,
    line,
    progress:
      status === "working" || status === "needs" ? progressFor(task.id, agents, known) : undefined,
    createdAt: task.createdAt,
    activityAt,
    // Without a trace nothing is known about its activity, so it is never called stuck.
    stuck:
      status === "working" && traced.length > 0 && now - Date.parse(activityAt) > STUCK_AFTER_MS,
    workspaceId: task.workspaceId,
    goalId: task.parentTaskId,
    parts: [],
    answerTaskId: status === "needs" ? task.id : undefined,
  };
}

// A planned part that has no task yet.
function pieceItem(piece: PlanPiece, known: Known, goal: TaskRecord): Item {
  const before = piece.waitsOn.flatMap((id) => {
    const upstream = known.pieces[id];
    return upstream === undefined || upstream.status === "done" ? [] : [upstream.title];
  });
  const text =
    piece.status === "queued"
      ? `Waiting for ${departmentName(known, piece.departmentId)} to be free`
      : before.length > 0
        ? `Starts after ${before.join(", ")}`
        : "Not started";
  return {
    id: piece.id,
    task: undefined,
    title: piece.title,
    status: "queued",
    team: piece.departmentId ?? "solo",
    agents: [],
    line: { text, tone: "quiet" },
    progress: undefined,
    createdAt: piece.createdAt,
    activityAt: piece.createdAt,
    stuck: false,
    workspaceId: undefined,
    goalId: goal.id,
    parts: [],
    answerTaskId: undefined,
  };
}

// The last rows built, so the next build keeps every row whose inputs did not change.
export interface BuiltRows {
  known: Known;
  now: number;
  rows: Map<string, Item>;
}

// What a task's row reads beyond its own records; when one changes, every row is built again.
const SHARED = ["agents", "departments", "pieces", "waiting", "chiefId", "milestones"] as const;

function unchanged(taskId: string, known: Known, now: number, before: BuiltRows): boolean {
  const was = before.known;
  if (now !== before.now || SHARED.some((key) => known[key] !== was[key])) return false;
  const entry = known.tasks[taskId];
  if (entry === undefined || entry !== was.tasks[taskId]) return false;
  return entry.sessionIds.every(
    (id) => known.sessions[id] === was.sessions[id] && known.traces[id] === was.traces[id],
  );
}

// Every loaded task as a row; a chief's goal carries its parts, planned ones included. A row whose
// inputs are unchanged is the same object as before, so a long list redraws only what changed.
export function buildRows(known: Known, now: number, before?: BuiltRows): BuiltRows {
  const rows = new Map<string, Item>();
  for (const item of buildItems(known, now, before)) rows.set(item.id, item);
  return { known, now, rows };
}

export function buildItems(known: Known, now: number, before?: BuiltRows): Item[] {
  const waiting = new Set(Object.values(known.waiting).map(({ event }) => event.sessionId));
  // A goal's row is filled in from its parts below, so it is always built anew.
  const goals = new Set(Object.values(known.pieces).map((piece) => piece.taskId));
  for (const { task } of Object.values(known.tasks)) {
    if (task.parentTaskId !== undefined) goals.add(task.parentTaskId);
  }
  const items = new Map<string, Item>();
  for (const { task } of Object.values(known.tasks)) {
    const kept =
      before === undefined || goals.has(task.id) || !unchanged(task.id, known, now, before)
        ? undefined
        : before.rows.get(task.id);
    items.set(task.id, kept ?? taskItem(task, known, waiting, now));
  }
  // The plan is read only for goals still open, so a finished goal finds its parts by their tasks.
  const started = new Map<string, Item[]>();
  for (const item of items.values()) {
    if (item.goalId === undefined) continue;
    started.set(item.goalId, [...(started.get(item.goalId) ?? []), item]);
  }
  for (const goal of items.values()) {
    if (goal.task === undefined) continue;
    const pieces = Object.values(known.pieces)
      .filter((piece) => piece.taskId === goal.id && piece.status !== "dropped")
      .toSorted((a, b) => a.createdAt.localeCompare(b.createdAt));
    if (pieces.length === 0) {
      const parts = started.get(goal.id);
      if (parts === undefined) continue;
      goal.parts = parts.toSorted((a, b) => a.createdAt.localeCompare(b.createdAt));
      const done = parts.filter((part) => part.status === "done").length;
      goal.progress = { done, total: parts.length, unit: "parts" };
      continue;
    }
    goal.parts = pieces.map((piece) => {
      const part = piece.pieceTaskId === undefined ? undefined : items.get(piece.pieceTaskId);
      if (part === undefined) return pieceItem(piece, known, goal.task as TaskRecord);
      // A part's task has no title of its own; the plan names it.
      if (part.task?.title === undefined) part.title = piece.title;
      return part;
    });
    const done = pieces.filter((piece) => piece.status === "done").length;
    goal.progress = { done, total: pieces.length, unit: "parts" };
    const asking = goal.parts.find((part) => part.status === "needs");
    if (goal.status !== "needs" && asking !== undefined) {
      goal.status = "needs";
      goal.answerTaskId = asking.id;
      const team = departmentName(known, asking.team);
      goal.line = { text: `${team}: ${asking.line?.text ?? "Needs you"}`, tone: "ask" };
    } else if (goal.status === "working" && goal.line === undefined) {
      const working = goal.parts.filter((part) => part.status === "working");
      const first = working[0];
      if (first !== undefined) {
        const more = working.length > 1 ? ` and ${working.length - 1} more` : "";
        const text = `${departmentName(known, first.team)}: ${first.title}${more}`;
        goal.line = { text, tone: "quiet" };
      }
    }
  }
  return [...items.values()];
}

export interface Filters {
  tab: Tab;
  query: string;
  teams: TeamKey[];
  workspaceId: string | undefined;
  started: Started;
  // "you", or an automation's id.
  startedBy?: string | undefined;
}

export const NO_FILTERS: Filters = {
  tab: "all",
  query: "",
  teams: [],
  workspaceId: undefined,
  started: "any",
  startedBy: undefined,
};

const startedByOf = (task: TaskRecord | undefined) =>
  task?.origin?.kind === "automation" ? task.origin.automationId : "you";

const DAY_MS = 24 * 60 * 60 * 1000;

function startedMatches(createdAt: string, started: Started, now: number): boolean {
  if (started === "any") return true;
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const at = Date.parse(createdAt);
  if (started === "today") return at >= midnight;
  if (started === "week") return at >= midnight - 6 * DAY_MS;
  return at < midnight - 6 * DAY_MS;
}

// Everything but the tab, so each tab can show how many it would hold; the Board's columns stand
// for the tabs.
export function narrowed(
  item: Item,
  filters: Filters,
  haystack: (item: Item) => string,
  now: number,
): boolean {
  if (filters.teams.length > 0 && !filters.teams.includes(item.team)) return false;
  if (filters.workspaceId !== undefined && item.workspaceId !== filters.workspaceId) return false;
  if (!startedMatches(item.createdAt, filters.started, now)) return false;
  if (filters.startedBy !== undefined && startedByOf(item.task) !== filters.startedBy) return false;
  const query = filters.query.trim().toLowerCase();
  return query === "" || haystack(item).toLowerCase().includes(query);
}

const onTab = (item: Item, tab: Tab) => statusOnTab(item.status, tab);

export function tabCounts(
  items: Item[],
  filters: Filters,
  haystack: (item: Item) => string,
  now: number,
): Record<Tab, number> {
  const counts: Record<Tab, number> = { all: 0, needs: 0, active: 0, review: 0, done: 0, ended: 0 };
  for (const item of items) {
    if (!narrowed(item, filters, haystack, now)) continue;
    counts.all += 1;
    for (const tab of Object.keys(counts) as Tab[]) {
      // A goal that needs you only through a part is counted once, by that part.
      if (tab === "needs" && item.parts.some((part) => part.status === "needs")) continue;
      if (tab !== "all" && onTab(item, tab)) counts[tab] += 1;
    }
  }
  return counts;
}

export interface Row {
  item: Item;
  // Shown under the row, only for a goal.
  parts: Item[];
  // Set when a part is shown apart from its goal.
  goalTitle: string | undefined;
}

export interface Group {
  key: string;
  rows: Row[];
}

const OPEN: RowStatus[] = ["needs", "working", "queued"];

// Open work stays on top; the rest is newest first by the time each row shows.
function sortRows(rows: Row[]): Row[] {
  const closed = (row: Row) => (OPEN.includes(row.item.status) ? 0 : 1);
  return rows.toSorted(
    (a, b) => closed(a) - closed(b) || b.item.activityAt.localeCompare(a.item.activityAt),
  );
}

// A team that needs the user first, then one at work, then by newest activity; the name settles
// the rest.
function byUrgency(groups: Group[], teamOrder: TeamKey[]): Group[] {
  const statuses = (group: Group) =>
    group.rows.flatMap((row) => [row.item.status, ...row.parts.map((part) => part.status)]);
  const rank = (group: Group) => {
    const all = statuses(group);
    if (all.includes("needs")) return 0;
    return all.some((status) => status === "working" || status === "queued") ? 1 : 2;
  };
  const newest = (group: Group) =>
    group.rows.reduce(
      (latest, row) => (row.item.activityAt > latest ? row.item.activityAt : latest),
      "",
    );
  return groups.toSorted(
    (a, b) =>
      rank(a) - rank(b) ||
      newest(b).localeCompare(newest(a)) ||
      teamOrder.indexOf(a.key) - teamOrder.indexOf(b.key),
  );
}

function dayKey(iso: string, now: number): string {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const at = Date.parse(iso);
  if (at >= midnight) return "today";
  if (at >= midnight - DAY_MS) return "yesterday";
  if (at >= midnight - 6 * DAY_MS) return "week";
  return "older";
}

export const DAY_LABELS: Record<string, string> = {
  today: "Today",
  yesterday: "Yesterday",
  week: "Earlier this week",
  older: "Older",
};

/**
 * By team, a part sits under its chief's goal; it stands alone, named by its goal, only when its
 * goal is filtered out. By status or day, every task is its own row.
 */
export function groupRows(
  items: Item[],
  filters: Filters,
  by: GroupBy,
  haystack: (item: Item) => string,
  teamOrder: TeamKey[],
  now: number,
): Group[] {
  const matches = (item: Item) =>
    item.task !== undefined && onTab(item, filters.tab) && narrowed(item, filters, haystack, now);
  const tasks = items.filter((item) => item.task !== undefined);
  const titles = new Map(tasks.map((item) => [item.id, item.title]));
  const groups = new Map<string, Row[]>();
  const add = (key: string, row: Row) => groups.set(key, [...(groups.get(key) ?? []), row]);

  if (by === "team") {
    const shownGoals = new Set<string>();
    for (const item of tasks) {
      if (item.goalId !== undefined) continue;
      const own = matches(item);
      const partMatches = item.parts.filter(
        (part) =>
          (part.task === undefined ? onTab(part, filters.tab) : matches(part)) &&
          narrowed(part, filters, haystack, now),
      );
      const viaParts = filters.teams.length === 0 && partMatches.length > 0;
      if (!own && !viaParts) continue;
      shownGoals.add(item.id);
      add(item.team, { item, parts: own ? item.parts : partMatches, goalTitle: undefined });
    }
    for (const item of tasks) {
      if (item.goalId === undefined || shownGoals.has(item.goalId) || !matches(item)) continue;
      add(item.team, { item, parts: [], goalTitle: titles.get(item.goalId) });
    }
    const found = teamOrder.flatMap((key) => {
      const rows = groups.get(key);
      return rows === undefined ? [] : [{ key, rows: sortRows(rows) }];
    });
    return byUrgency(found, teamOrder);
  }

  for (const item of tasks) {
    if (!matches(item)) continue;
    const goalTitle = item.goalId === undefined ? undefined : titles.get(item.goalId);
    add(by === "status" ? item.status : dayKey(item.createdAt, now), {
      item,
      parts: [],
      goalTitle,
    });
  }
  const order = by === "status" ? STATUS_ORDER : Object.keys(DAY_LABELS);
  return order.flatMap((key) => {
    const rows = groups.get(key);
    return rows === undefined ? [] : [{ key, rows: sortRows(rows) }];
  });
}
