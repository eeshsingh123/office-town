import type { SessionRecord, TaskSearch, TaskSearchResult, TaskTab } from "@office-town/contract";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../../store/app-store.ts";
import { searchTasks } from "../../store/live.ts";
import { isLive, type TaskEntry } from "../../store/records.ts";
import type { Filters, Started } from "./task-list.ts";

const PAGE = 50;
// The Board's columns of closed work show their newest; the list has the rest.
export const COLUMN_SHOWN = 20;
const CLOSED: readonly TaskTab[] = ["review", "ended", "done"];
// The most the core sends at once.
const MOST = 200;
const TYPING_MS = 200;
const DAY_MS = 24 * 60 * 60 * 1000;

// What the core found among tasks the app does not follow live.
export interface Found {
  // When older matches wait behind "Show older tasks", when the oldest shown one started.
  oldest: string | undefined;
  next: string | undefined;
  // The newest of each closed column, for the Board.
  columns: ReadonlySet<string>;
  shown: number;
  counts: Record<TaskTab, number>;
  teams: ReadonlySet<string>;
  workspaceIds: ReadonlySet<string>;
}

// Back shows the last list at once while it is read again.
let last: { key: string; found: Found } | undefined;

function startedRange(started: Started, midnight: number): Pick<TaskSearch, "from" | "before"> {
  const weekStart = new Date(midnight - 6 * DAY_MS).toISOString();
  switch (started) {
    case "any":
      return {};
    case "today":
      return { from: new Date(midnight).toISOString() };
    case "week":
      return { from: weekStart };
    case "older":
      return { before: weekStart };
  }
}

function useTyped(text: string): string {
  const [typed, setTyped] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => setTyped(text), TYPING_MS);
    return () => clearTimeout(timer);
  }, [text]);
  return typed;
}

/**
 * Counts what may change the core's answer: a held task's status fields, one going live or quiet,
 * one deleted, or a new one. Older tasks only added to the app, as a search does, change nothing.
 */
export function useTaskMoves(tasks: Record<string, TaskEntry>, live: ReadonlySet<string>): number {
  const before = useRef<Map<string, string>>(undefined);
  const [moves, setMoves] = useState(0);
  useEffect(() => {
    const now = new Map(
      Object.values(tasks).map(({ task }) => [
        task.id,
        live.has(task.id) ? "live" : `${task.state}:${task.reviewedAt}:${task.title}`,
      ]),
    );
    const known = before.current;
    before.current = now;
    if (known === undefined) return;
    const newest = Object.values(tasks).reduce(
      (latest, { task }) =>
        known.has(task.id) && task.createdAt > latest ? task.createdAt : latest,
      "",
    );
    const moved =
      [...known].some(([id, signature]) => now.get(id) !== signature) ||
      Object.values(tasks).some(({ task }) => !known.has(task.id) && task.createdAt > newest);
    if (moved) setMoves((count) => count + 1);
  }, [tasks, live]);
  return moves;
}

// The tasks an agent is at work on: the app follows those, the core searches the rest.
export function useLiveTasks(
  tasks: Record<string, TaskEntry>,
  sessions: Record<string, SessionRecord>,
): ReadonlySet<string> {
  return useMemo(
    () =>
      new Set(
        Object.values(tasks).flatMap((entry) => (isLive(entry, sessions) ? [entry.task.id] : [])),
      ),
    [tasks, sessions],
  );
}

// Reads from the newest down to `count` matches, a page at a time.
async function readDown(search: Partial<TaskSearch>, count: number): Promise<TaskSearchResult> {
  let result = await searchTasks({ ...search, limit: Math.min(MOST, count) });
  let { tasks } = result;
  while (tasks.length < count && result.next !== undefined) {
    const limit = Math.min(MOST, count - tasks.length);
    result = await searchTasks({ ...search, limit, cursor: result.next });
    tasks = [...tasks, ...result.tasks];
  }
  return { ...result, tasks };
}

function toFound(
  result: TaskSearchResult,
  shown: number,
  oldest: string | undefined,
  columns: ReadonlySet<string> = new Set(),
): Found {
  return {
    columns,
    oldest: result.next === undefined ? undefined : oldest,
    next: result.next,
    shown,
    counts: result.counts,
    teams: new Set(result.teams),
    workspaceIds: new Set(result.workspaceIds),
  };
}

/**
 * Search, filters and counts cover every task the core holds, not only those loaded. `teams` are
 * the names the page shows for each team, so typing "Assistants" finds their older tasks too.
 */
export function useTaskSearch(
  filters: Filters,
  teams: readonly { key: string; name: string }[],
  moves: number,
  now: number,
  board: boolean,
) {
  const text = useTyped(filters.query);
  const needle = text.trim().toLowerCase();
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const search: Partial<TaskSearch> = {
    text,
    textTeams:
      needle === ""
        ? []
        : teams.filter((team) => team.name.toLowerCase().includes(needle)).map(({ key }) => key),
    // The Board has a column per status, so it reads every tab at once.
    tab: board ? "all" : filters.tab,
    teams: filters.teams,
    ...(filters.workspaceId === undefined ? {} : { workspaceId: filters.workspaceId }),
    ...(filters.startedBy === undefined ? {} : { startedBy: filters.startedBy }),
    ...startedRange(filters.started, midnight),
  };
  const key = JSON.stringify([board, search]);
  const [found, setFound] = useState(last?.key === key ? last.found : undefined);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const current = useRef({ key, shown: last?.key === key ? last.found.shown : 0 });
  // A page that arrives after the filters changed belongs to the old list.
  const latest = useRef(key);
  latest.current = key;

  const keep = (next: Found) => {
    current.current = { key, shown: next.shown };
    last = { key, found: next };
    setFound(next);
    setFailed(false);
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `search`.
  useEffect(() => {
    let live = true;
    // Read again for the same search, it keeps every task already shown.
    const count = current.current.key === key ? Math.max(PAGE, current.current.shown) : PAGE;
    // Read on their own, or a long list to review would leave Done empty.
    const closed = board
      ? CLOSED.map((tab) => searchTasks({ ...search, tab, limit: COLUMN_SHOWN }))
      : [];
    Promise.all([readDown(search, count), ...closed])
      .then(([result, ...columns]) => {
        const ids = new Set(columns.flatMap(({ tasks }) => tasks.map(({ id }) => id)));
        if (live) keep(toFound(result, result.tasks.length, result.tasks.at(-1)?.createdAt, ids));
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [key, moves, tries]);

  const showOlder = async () => {
    if (found?.next === undefined) return;
    try {
      const result = await searchTasks({ ...search, limit: PAGE, cursor: found.next });
      if (latest.current !== key) return;
      const oldest = result.tasks.at(-1)?.createdAt ?? found.oldest;
      keep(toFound(result, found.shown + result.tasks.length, oldest));
    } catch {
      setFailed(true);
    }
  };

  return { found, failed, retry: () => setTries((count) => count + 1), showOlder };
}

// Counts the moves of the tasks the app holds, for a page that shows counts of every task.
export function useMoves(): number {
  const tasks = useApp((state) => state.tasks);
  const sessions = useApp((state) => state.sessions);
  return useTaskMoves(tasks, useLiveTasks(tasks, sessions));
}

// How many tasks are on a tab, older ones the app has not loaded included; read again when a task
// moves. Undefined until read.
export function useTaskCount(tab: TaskTab, moves: number, from?: number): number | undefined {
  const [count, setCount] = useState<number>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: read again when a task moves
  useEffect(() => {
    let current = true;
    const since = from === undefined ? {} : { from: new Date(from).toISOString() };
    searchTasks({ tab, limit: 1, ...since })
      .then((result) => {
        if (current) setCount(result.counts[tab]);
      })
      .catch((failure: unknown) => console.error("Could not count the tasks.", failure));
    return () => {
      current = false;
    };
  }, [tab, from, moves]);
  return count;
}
