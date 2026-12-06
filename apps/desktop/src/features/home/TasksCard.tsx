import { CircleCheck, Coffee } from "lucide-react";
import { Tabs } from "radix-ui";
import { navigate } from "../../store/app-store.ts";
import { forSession, useKept } from "../../store/kept.ts";
import card from "../../ui/Card.module.css";
import { Card } from "../../ui/Card.tsx";
import { Count } from "../../ui/Count.tsx";
import { EmptyState } from "../../ui/EmptyState.tsx";
import { ago } from "../../ui/format.ts";
import { TaskStatusTag } from "../tasks/TaskStatusIcon.tsx";
import { showTasksTab, useTeams } from "../tasks/TasksView.tsx";
import type { Item, Tab } from "../tasks/task-list.ts";
import { WorkerName } from "../tasks/WorkerName.tsx";
import styles from "./Home.module.css";

type Shown = "working" | "review" | "recent";

// Unset until the user picks a tab, so Home opens on one with tasks.
const SHOWN = forSession<Shown | undefined>("home.tasks-tab", undefined);
const ROWS = 5;
const TASKS_TAB: Record<Shown, Tab> = { working: "active", review: "review", recent: "all" };

// The team in its colour; an assistant by its own name.
function Team({ item }: { item: Item }) {
  const teams = useTeams();
  const [first] = item.agents;
  if (item.team === "solo") return first === undefined ? null : <WorkerName agent={first} />;
  const team = teams.get(item.team);
  if (team === undefined) return null;
  return (
    <span className={styles.team} style={{ color: team.colour }}>
      {team.name}
    </span>
  );
}

function Row({ item, shown, now }: { item: Item; shown: Shown; now: number }) {
  const progress = item.progress;
  const detail =
    shown === "working"
      ? item.line?.text
      : shown === "review"
        ? `Finished ${ago(item.activityAt, now)}`
        : ago(item.createdAt, now);
  return (
    <li>
      <button
        type="button"
        className={`${card.row} ${styles.taskRow}`}
        onClick={() => navigate({ name: "task", taskId: item.id })}
      >
        <span className={card.rowText}>
          <span className={card.rowName}>{item.title}</span>
          <span className={card.rowLine}>
            <Team item={item} />
            {detail === undefined ? null : ` · ${detail}`}
          </span>
        </span>
        {shown === "working" ? (
          <>
            {progress === undefined ? (
              <span className={styles.progress} data-empty />
            ) : (
              <span
                className={styles.progress}
                role="img"
                aria-label={`${progress.done} of ${progress.total} ${progress.unit} done`}
              >
                <i style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} />
              </span>
            )}
            <span className={styles.since}>{ago(item.createdAt, now)}</span>
          </>
        ) : shown === "recent" ? (
          <TaskStatusTag status={item.status} />
        ) : null}
      </button>
    </li>
  );
}

const EMPTY: Record<Exclude<Shown, "recent">, { title: string; icon: typeof Coffee }> = {
  working: { title: "No task is at work", icon: Coffee },
  review: { title: "Nothing to review", icon: CircleCheck },
};

// Home: tasks at work with their step, results to review, and the latest started.
export function TasksCard({ items, now }: { items: readonly Item[]; now: number }) {
  const [picked, setShown] = useKept(SHOWN);
  const byActivity = (status: Item["status"]) =>
    items
      .filter((item) => item.status === status)
      .toSorted((a, b) => b.activityAt.localeCompare(a.activityAt));
  const lists: Record<Shown, Item[]> = {
    working: byActivity("working"),
    review: byActivity("review"),
    recent: items.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
  const shown =
    picked ??
    (lists.working.length > 0 ? "working" : lists.review.length > 0 ? "review" : "recent");
  const rows = lists[shown];
  return (
    <Tabs.Root value={shown} onValueChange={(next) => setShown(next as Shown)}>
      <Card
        id="home-tasks-title"
        title="Tasks"
        head={
          <Tabs.List className={styles.tabs} aria-label="Tasks">
            <Tabs.Trigger value="working" className={styles.tab}>
              Working
              <Count value={lists.working.length} tone={shown === "working" ? "accent" : "plain"} />
            </Tabs.Trigger>
            <Tabs.Trigger value="review" className={styles.tab}>
              To review
              <Count value={lists.review.length} tone={shown === "review" ? "accent" : "plain"} />
            </Tabs.Trigger>
            <Tabs.Trigger value="recent" className={styles.tab}>
              Recent
            </Tabs.Trigger>
          </Tabs.List>
        }
        link={{ label: "All in Tasks", open: () => showTasksTab(TASKS_TAB[shown]) }}
      >
        <Tabs.Content value={shown} className={styles.tabPanel}>
          {rows.length === 0 && shown !== "recent" ? (
            <EmptyState icon={EMPTY[shown].icon} title={EMPTY[shown].title} size="panel" />
          ) : (
            <ul className={card.rows}>
              {rows.slice(0, ROWS).map((item) => (
                <Row key={item.id} item={item} shown={shown} now={now} />
              ))}
            </ul>
          )}
        </Tabs.Content>
      </Card>
    </Tabs.Root>
  );
}
