import type { Item, RowStatus, Tab } from "./task-list.ts";

type ColumnId = "needs" | "active" | "review" | "ended" | "done";

export interface Column {
  id: ColumnId;
  title: string;
  status: RowStatus;
  // The tab that lists all of a column's tasks; only closed work can hold more than the app loads.
  tab?: Tab;
  // Shown only while it holds something, so the everyday columns keep their place and width.
  optional?: true;
  cards: Item[];
}

const COLUMNS: Omit<Column, "cards">[] = [
  { id: "needs", title: "Needs you", status: "needs" },
  { id: "active", title: "In progress", status: "working" },
  { id: "review", title: "To review", status: "review", tab: "review" },
  { id: "ended", title: "Failed or stopped", status: "failed", tab: "ended", optional: true },
  { id: "done", title: "Done", status: "done", tab: "done" },
];

const COLUMN_OF: Record<RowStatus, ColumnId> = {
  needs: "needs",
  working: "active",
  queued: "active",
  stopped: "ended",
  failed: "ended",
  review: "review",
  done: "done",
};

// Whether the item itself asks, rather than a goal that needs the user only through a part.
export const asksItself = (item: Item) =>
  item.status === "needs" && (item.answerTaskId === undefined || item.answerTaskId === item.id);

// The same statuses as the list, newest first. A goal whose part asks is at work, so the ask shows
// once, on the part. What waits to start comes after what is at work.
export function boardColumns(items: readonly Item[], matches: (item: Item) => boolean): Column[] {
  const cards = items
    .flatMap((item) => [item, ...item.parts.filter((part) => part.task === undefined)])
    .filter(matches)
    .toSorted(
      (a, b) =>
        Number(a.status === "queued") - Number(b.status === "queued") ||
        b.activityAt.localeCompare(a.activityAt),
    );
  const columnOf = (item: Item) =>
    item.status === "needs" && !asksItself(item) ? "active" : COLUMN_OF[item.status];
  return COLUMNS.map((column) => ({
    ...column,
    cards: cards.filter((item) => columnOf(item) === column.id),
  }));
}
