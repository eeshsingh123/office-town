import type { AccountUsage, TaskRecord } from "@office-town/contract";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api/client.ts";
import { useApp } from "../../store/app-store.ts";
import { dateText } from "../../ui/format.ts";
import { teamOf } from "../tasks/task-list.ts";
import { tokensOf } from "../usage/accounts.tsx";

export type Span = "day" | "week";

export interface Bucket {
  start: number;
  end: number;
  label: string;
  // Today, or this week.
  current: boolean;
}

const DAYS = 7;
export const WEEKS = 8;
// Read again after this, or when Home opens later.
const KEPT_MS = 5 * 60_000;

const dayStart = (at: number) => {
  const date = new Date(at);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};
// Local days, so a clock change never moves a day's start.
const addDays = (at: number, days: number) => {
  const date = new Date(at);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days).getTime();
};
// Weeks start on Monday.
export const weekStart = (at: number) => addDays(dayStart(at), -((new Date(at).getDay() + 6) % 7));

// The last 7 days by day, or the last 8 weeks by week, oldest first.
export function bucketsOf(span: Span, now: number): Bucket[] {
  if (span === "day") {
    const today = dayStart(now);
    return Array.from({ length: DAYS }, (_, index) => {
      const start = addDays(today, index - (DAYS - 1));
      const current = start === today;
      return {
        start,
        end: addDays(start, 1),
        label: current ? "Today" : dateText(start, "shortWeekday"),
        current,
      };
    });
  }
  const thisWeek = weekStart(now);
  return Array.from({ length: WEEKS }, (_, index) => {
    const start = addDays(thisWeek, 7 * (index - (WEEKS - 1)));
    const current = start === thisWeek;
    return {
      start,
      end: addDays(start, 7),
      label: current ? "This week" : dateText(start, "dayMonth"),
      current,
    };
  });
}

// The first day of the calendar: Monday, 8 weeks back.
export const rangeStart = (now: number) => addDays(weekStart(now), -7 * (WEEKS - 1));

export const dayOf = (at: number) => dayStart(at);
// The first of the last 7 days, today included.
export const lastWeek = (today: number) => addDays(today, 1 - DAYS);
export const nextDay = (at: number) => addDays(at, 1);

interface Kept<T> {
  at: number;
  promise: Promise<T>;
}
const kept = new Map<string, Kept<unknown>>();

function keptRead<T>(key: string, read: () => Promise<T>): Promise<T> {
  const held = kept.get(key) as Kept<T> | undefined;
  if (held !== undefined && Date.now() - held.at < KEPT_MS) return held.promise;
  const promise = read();
  kept.set(key, { at: Date.now(), promise });
  promise.catch(() => kept.delete(key));
  return promise;
}

function useRead<T>(key: string, read: () => Promise<T>): T | "failed" | undefined {
  const [value, setValue] = useState<{ key: string; value: T | "failed" }>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key names everything read
  useEffect(() => {
    let current = true;
    keptRead(key, read)
      .then((result) => current && setValue({ key, value: result }))
      .catch(() => current && setValue({ key, value: "failed" }));
    return () => {
      current = false;
    };
  }, [key]);
  return value?.key === key ? value.value : undefined;
}

// Every task started since a time, a page at a time; the range bounds how many.
async function tasksSince(from: number): Promise<TaskRecord[]> {
  const tasks: TaskRecord[] = [];
  let cursor: string | undefined;
  do {
    const page = await api.searchTasks({
      from: new Date(from).toISOString(),
      limit: 200,
      ...(cursor === undefined ? {} : { cursor }),
    });
    tasks.push(...page.tasks);
    cursor = page.next;
  } while (cursor !== undefined);
  return tasks;
}

export interface Started {
  at: number;
  team: string;
  // The task's own tokens, summed over its turns.
  tokens: number;
}

const sameStarted = (one: readonly Started[], other: readonly Started[]) =>
  one.length === other.length &&
  one.every((task, index) => {
    const its = other[index];
    return task.at === its?.at && task.team === its.team && task.tokens === its.tokens;
  });

// Tasks the user started in the calendar's 8 weeks, parts of a chief's goal left out as on Home;
// tasks started since the read join from the app's own records. The list stays the same object
// until one is started or uses more, so the charts are not drawn again for every change to a task.
export function useStarted(now: number): Started[] | "failed" | undefined {
  const from = rangeStart(now);
  const read = useRead(`tasks:${from}`, () => tasksSince(from));
  const tasks = useApp((state) => state.tasks);
  const agents = useApp((state) => state.agents);
  const departments = useApp((state) => state.departments);
  const chiefId = useApp((state) => state.chiefId);
  const shown = useRef<Started[]>([]);
  return useMemo(() => {
    if (read === undefined || read === "failed") return read;
    const all = new Map(read.map((task) => [task.id, task]));
    for (const { task } of Object.values(tasks)) all.set(task.id, task);
    const known = { agents, departments, chiefId };
    const started = [...all.values()]
      .filter((task) => task.parentTaskId === undefined && Date.parse(task.createdAt) >= from)
      .map((task) => ({
        at: Date.parse(task.createdAt),
        team: teamOf(task, known),
        tokens: task.usage.reduce(
          (sum, use) => sum + use.inputTokens - use.cachedInputTokens + use.outputTokens,
          0,
        ),
      }));
    if (!sameStarted(started, shown.current)) shown.current = started;
    return shown.current;
  }, [read, tasks, agents, departments, chiefId, from]);
}

export interface Tokens {
  // Per bucket, oldest first.
  totals: number[];
  // Over the whole span, by account and agent.
  rows: AccountUsage[];
  // The total of the same time before the span.
  earlier: number;
}

// The core sums turns ended since a time; a day's or week's tokens are the difference between
// the sums from its start and from the next one's (D-150), so no new API.
export function useTokens(span: Span, now: number): Tokens | "failed" | undefined {
  const buckets = bucketsOf(span, now);
  const first = buckets[0]?.start ?? now;
  const before = addDays(first, -buckets.length * (span === "day" ? 1 : 7));
  return useRead(`tokens:${span}:${first}`, async () => {
    const [longer = [], ...sums] = await Promise.all(
      [before, ...buckets.map((bucket) => bucket.start)].map((start) =>
        api.listAccountUsage(new Date(start).toISOString()),
      ),
    );
    const totals = sums.map(tokensOf);
    return {
      totals: totals.map((total, index) => Math.max(0, total - (totals[index + 1] ?? 0))),
      rows: sums[0] ?? [],
      earlier: Math.max(0, tokensOf(longer) - (totals[0] ?? 0)),
    };
  });
}
