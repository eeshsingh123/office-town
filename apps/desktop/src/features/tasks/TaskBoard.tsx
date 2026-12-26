import type { TaskRecord } from "@office-town/contract";
import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { nameAndKind } from "../../store/agent-names.ts";
import { type AppState, navigate, useApp } from "../../store/app-store.ts";
import { ContextMenu, MoreMenu } from "../../ui/ActionMenu.tsx";
import { Button } from "../../ui/Button.tsx";
import { Count } from "../../ui/Count.tsx";
import { ago, taskName } from "../../ui/format.ts";
import { EfficientMark, MilestoneCount } from "../../ui/Marks.tsx";
import { ProviderLogo } from "../providers/ProviderLogo.tsx";
import { asksItself, boardColumns, type Column } from "./board-columns.ts";
import styles from "./TaskBoard.module.css";
import { TaskStatusIcon } from "./TaskStatusIcon.tsx";
import type { Item, Tab } from "./task-list.ts";
import { continueWork, taskMenu } from "./task-menu.ts";
import { COLUMN_SHOWN } from "./use-task-search.ts";

type Known = Pick<AppState, "chiefId" | "agents" | "departments" | "sessions" | "tasks">;

interface Owner {
  who: string;
  harness: string | undefined;
}

function ownerOf(task: TaskRecord, state: Known): Owner {
  const { chiefId, agents, departments, sessions, tasks } = state;
  const firstSession = sessions[tasks[task.id]?.sessionIds[0] ?? ""];
  const firstAgent = firstSession === undefined ? undefined : agents[firstSession.agentId];
  const chief = chiefId === undefined ? undefined : agents[chiefId];
  const department = task.departmentId === undefined ? undefined : departments[task.departmentId];
  const isChief = chiefId !== undefined && task.leadAgentId === chiefId;
  const harness = firstSession?.options.harness ?? (isChief ? chief?.settings.harness : undefined);
  return {
    who:
      department?.name ??
      (isChief ? "Chief" : firstAgent === undefined ? "An agent" : nameAndKind(firstAgent)),
    harness,
  };
}

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

// One line under the owner: what it asks, does, waits on, or how it was cut off.
function StatusLine({ item }: { item: Item }): ReactNode {
  const [error, setError] = useState<string>();
  const taskId = item.task?.id;
  const cont =
    taskId === undefined ? null : (
      <button
        type="button"
        className={styles.inline}
        onClick={() =>
          void continueWork(taskId).catch((failure: unknown) =>
            setError(failure instanceof Error ? failure.message : String(failure)),
          )
        }
      >
        Resume
      </button>
    );
  switch (item.status) {
    case "needs":
      return (
        <span className={`${styles.line} ${asksItself(item) ? styles.ask : ""}`}>
          <span className={styles.askText}>{item.line?.text ?? "Asks you"}</span>
        </span>
      );
    case "working":
    case "queued":
      return item.line === undefined ? null : (
        <span className={styles.line}>
          {item.status === "queued" ? <TaskStatusIcon status="queued" size={13} /> : null}
          <span className={styles.clip}>{item.line.text}</span>
        </span>
      );
    case "stopped":
    case "failed":
      return (
        <span className={`${styles.line} ${item.status === "failed" ? styles.bad : ""}`}>
          <TaskStatusIcon status={item.status} size={13} />
          <span className={styles.clip}>
            {item.status === "failed" ? "Failed" : (item.line?.text ?? "Stopped")}
          </span>
          {cont}
          {error === undefined ? null : <span className={styles.error}>{error}</span>}
        </span>
      );
    case "review":
    case "done":
      return null;
  }
}

const OPEN = new Set<Item["status"]>(["needs", "working"]);
const FINISHED = new Set<Item["status"]>(["review", "done"]);

interface CardProps {
  item: Item;
  known: Known;
  outputs: number;
  now: number;
}

function Card({ item, known, outputs, now }: CardProps) {
  const { task } = item;
  const owner = task === undefined ? undefined : ownerOf(task, known);
  const goal = item.goalId === undefined ? undefined : known.tasks[item.goalId]?.task;
  const asks = asksItself(item);
  const card = (
    <li className={`${styles.card} ${asks ? styles.needs : ""}`}>
      <div className={styles.titleRow}>
        <button
          type="button"
          className={styles.title}
          title={item.title}
          onClick={() => navigate({ name: "task", taskId: task?.id ?? item.goalId ?? item.id })}
        >
          <span className={styles.titleText}>{item.title}</span>
        </button>
        {task?.efficient ? <EfficientMark /> : null}
        {task === undefined ? null : (
          <MoreMenu menu={() => taskMenu(task.id)} label={`More for ${item.title}`} />
        )}
      </div>
      {/* The team on its own line, its AI app as a logo. */}
      <span className={styles.owner}>
        {owner?.harness === undefined ? null : <ProviderLogo harness={owner.harness} size="sm" />}
        <span className={styles.who} title={owner?.who}>
          {owner?.who ?? "Not started"}
        </span>
      </span>
      {goal === undefined ? null : (
        <span className={styles.line}>
          <span className={styles.clip}>Chief's goal: {taskName(goal)}</span>
        </span>
      )}
      <StatusLine item={item} />
      {task === undefined ? null : (
        <div className={styles.foot}>
          {asks ? (
            <Button variant="primary" onClick={() => navigate({ name: "task", taskId: task.id })}>
              Answer
            </Button>
          ) : item.progress !== undefined && OPEN.has(item.status) ? (
            <span className={styles.meta}>
              {item.progress.unit === "milestones" ? (
                <MilestoneCount done={item.progress.done} all={item.progress.total} size={14} />
              ) : (
                `${item.progress.done} of ${item.progress.total} ${item.progress.unit}`
              )}
            </span>
          ) : outputs > 0 && FINISHED.has(item.status) ? (
            <button
              type="button"
              className={styles.inline}
              onClick={() => navigate({ name: "task", taskId: task.id, tab: "outputs" })}
            >
              {plural(outputs, "output")}
            </button>
          ) : null}
          <span className={styles.time}>{ago(item.activityAt, now)}</span>
        </div>
      )}
    </li>
  );
  return task === undefined ? (
    card
  ) : (
    <ContextMenu menu={() => taskMenu(task.id)}>{card}</ContextMenu>
  );
}

// Which column a tab picked in the list, or a link such as Home's "to review", points at.
const COLUMN_FOR: Partial<Record<Tab, Column["id"]>> = {
  needs: "needs",
  active: "active",
  review: "review",
  ended: "ended",
  done: "done",
};

interface TaskBoardProps {
  items: Item[];
  // What the page's filters let through.
  matches: (item: Item) => boolean;
  // How many tasks each tab holds, older ones included; blank until known.
  counts: Record<Tab, number> | undefined;
  tab: Tab;
  onSeeAll: (tab: Tab) => void;
  now: number;
}

// Tasks as cards in a column per status, under the same filters as the list.
export function TaskBoard({ items, matches, counts, tab, onSeeAll, now }: TaskBoardProps) {
  const tasks = useApp((state) => state.tasks);
  const sessions = useApp((state) => state.sessions);
  const agents = useApp((state) => state.agents);
  const departments = useApp((state) => state.departments);
  const chiefId = useApp((state) => state.chiefId);
  const outputs = useApp((state) => state.outputs);
  const outputCounts = useMemo(() => {
    const perTask = new Map<string, number>();
    for (const output of Object.values(outputs)) {
      perTask.set(output.taskId, (perTask.get(output.taskId) ?? 0) + 1);
    }
    return perTask;
  }, [outputs]);
  const known = { chiefId, agents, departments, sessions, tasks };
  const columns = boardColumns(items, matches)
    .map((column) => {
      const all = column.tab === undefined ? 0 : (counts?.[column.tab] ?? 0);
      return { ...column, total: Math.max(all, column.cards.length) };
    })
    .filter((column) => column.optional !== true || column.total > 0);

  // In a narrow window the column asked for may start out of sight.
  const board = useRef<HTMLDivElement>(null);
  const asked = useRef(COLUMN_FOR[tab]);
  useEffect(() => {
    const column = board.current?.querySelector(`[data-column="${asked.current}"]`);
    column?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, []);

  return (
    <div
      ref={board}
      className={styles.board}
      style={{ "--columns": columns.length } as CSSProperties}
    >
      {columns.map((column) => {
        const { tab: listTab, total } = column;
        // Open work always shows in full.
        const visible = listTab === undefined ? column.cards : column.cards.slice(0, COLUMN_SHOWN);
        return (
          <section
            key={column.id}
            className={styles.column}
            data-column={column.id}
            aria-label={column.title}
          >
            <h2 className={styles.head}>
              <TaskStatusIcon status={column.status} />
              {column.title}
              <span className={styles.count}>
                <Count
                  value={total}
                  tone={column.id === "needs" && total > 0 ? "urgent" : "plain"}
                />
              </span>
            </h2>
            <div className={styles.lane}>
              <ul className={styles.cards}>
                {visible.map((item) => (
                  <Card
                    key={item.id}
                    item={item}
                    known={known}
                    outputs={outputCounts.get(item.id) ?? 0}
                    now={now}
                  />
                ))}
              </ul>
              {listTab === undefined || total <= visible.length ? null : (
                <button type="button" className={styles.seeAll} onClick={() => onSeeAll(listTab)}>
                  See all {total} in the list
                </button>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
