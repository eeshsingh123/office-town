import { GraduationCap, Plus } from "lucide-react";
import { Fragment } from "react";
import { nameOf } from "../../store/agent-names.ts";
import { navigate, useApp } from "../../store/app-store.ts";
import { Button } from "../../ui/Button.tsx";
import { Fact, Facts } from "../../ui/Facts.tsx";
import { ago, compactCount } from "../../ui/format.ts";
import { useNow } from "../../ui/use-now.ts";
import { UpcomingRunsCard } from "../automations/UpcomingRunsCard.tsx";
import { useNewPosts } from "../feed/feed.ts";
import { type Ask, waitedFor } from "../needs-you/queue.ts";
import { useAsks } from "../needs-you/use-asks.ts";
import { Composer } from "../new-task/Composer.tsx";
import { selectAgent, selectRoom } from "../office/office-state.ts";
import { saveOnboarding } from "../onboarding/onboarding.ts";
import { useNextTutorial } from "../onboarding/TutorialList.tsx";
import { startTutorial } from "../onboarding/tutorial-state.ts";
import { showTasksTab } from "../tasks/TasksView.tsx";
import type { Item, RowStatus } from "../tasks/task-list.ts";
import { useTaskItems } from "../tasks/use-items.ts";
import { LimitStops } from "../usage/LimitStops.tsx";
import { PlanUsageCard } from "../usage/PlanUsageCard.tsx";
import { UsagePauses } from "../usage/UsagePauses.tsx";
import { ActivityCard } from "./ActivityCard.tsx";
import { useTokens } from "./activity.ts";
import { DamagedHistory } from "./DamagedHistory.tsx";
import { FeedCard } from "./FeedCard.tsx";
import { useGreeting } from "./greeting.ts";
import styles from "./Home.module.css";
import { NeedsYouCard } from "./NeedsYouCard.tsx";
import { StoppedTasksCard } from "./StoppedTasksCard.tsx";
import { TasksCard } from "./TasksCard.tsx";

// Names shown before the rest fold into "and N more".
const SHOWN_WORKERS = 2;
// Harnesses named under the tokens tile.
const SHOWN_HARNESSES = 2;

interface Worker {
  key: string;
  name: string;
  open: () => void;
  // Several assistants, named as one count.
  many?: true;
}

// Who is working, by name: each department, the chief, then the assistants as one count.
function useWorkers(working: Item[]): Worker[] {
  const departments = useApp((state) => state.departments);
  const chiefId = useApp((state) => state.chiefId);
  const chiefName = useApp((state) =>
    state.chiefId === undefined ? undefined : nameOf(state.agents[state.chiefId]),
  );
  const teams = new Set(working.map((item) => item.team));
  const workers: Worker[] = [];
  for (const department of Object.values(departments)) {
    if (!teams.has(department.id)) continue;
    workers.push({
      key: department.id,
      name: department.name,
      open: () => selectRoom(department.id),
    });
  }
  if (teams.has("chief") && chiefId !== undefined) {
    workers.push({ key: "chief", name: chiefName ?? "Chief", open: () => selectAgent(chiefId) });
  }
  const assistants = working.filter((item) => item.team === "solo").length;
  if (assistants > 0) {
    workers.push({
      key: "solo",
      name: assistants === 1 ? "An assistant" : `${assistants} assistants`,
      open: () => showTasksTab("active"),
      ...(assistants === 1 ? {} : { many: true as const }),
    });
  }
  return workers;
}

// "Design and Research are working", each name opening where it works.
function WorkingLine({ workers }: { workers: Worker[] }) {
  const shown = workers.slice(0, SHOWN_WORKERS);
  const more = workers.length - shown.length;
  const links: Worker[] =
    more > 0
      ? [...shown, { key: "more", name: `${more} more`, open: () => showTasksTab("active") }]
      : shown;
  const plural = workers.length > 1 || workers[0]?.many === true;
  return (
    <>
      {links.map((link, index) => (
        <Fragment key={link.key}>
          {index === 0 ? null : index === links.length - 1 ? " and " : ", "}
          <button type="button" className={`${styles.count} ${styles.worker}`} onClick={link.open}>
            {link.name}
          </button>
        </Fragment>
      ))}
      {plural ? " are working" : " is working"}
    </>
  );
}

// Who is working, then counts that each open their list; tasks are counted as the Tasks tabs
// count them. With nothing going on, an invitation to start one.
function StatusLine({ items, workers }: { items: Item[]; workers: Worker[] }) {
  const count = (status: RowStatus) => items.filter((item) => item.status === status).length;
  const hasTeam = useApp(
    (state) => state.chiefId !== undefined || Object.keys(state.departments).length > 0,
  );
  const needs = count("needs");
  const newPosts = useNewPosts();
  const feedOpened = useApp((state) => state.feedSeenAt !== undefined);
  const postsWhere = feedOpened ? "since you were here" : "in Feed";
  const parts = [
    {
      key: "needs",
      count: needs,
      text: needs === 1 ? "needs you" : "need you",
      open: () => navigate({ name: "needs-you" }),
    },
    {
      key: "review",
      count: count("review"),
      text: "to review",
      open: () => showTasksTab("review"),
    },
    {
      key: "feed",
      count: newPosts,
      text: `${newPosts === 1 ? "new post" : "new posts"} ${postsWhere}`,
      open: () => navigate({ name: "feed" }),
    },
  ].filter((part) => part.count > 0);
  if (workers.length === 0 && parts.length === 0) {
    return <>{hasTeam ? "Your team is idle and ready for a new task." : "Ready for a new task."}</>;
  }
  return (
    <Facts>
      {workers.length === 0 ? null : (
        <span>
          <WorkingLine workers={workers} />
        </span>
      )}
      {parts.map((part) => (
        <Fact key={part.key} count={part.count} urgent={part.key === "needs"} onClick={part.open}>
          {part.text}
        </Fact>
      ))}
    </Facts>
  );
}

function Tile(props: {
  label: string;
  value: string | number;
  line: string;
  tone?: "attention" | "accent" | "review";
  urgent?: boolean;
  open: () => void;
}) {
  return (
    <button type="button" className={styles.tile} onClick={props.open}>
      <span className={styles.tileLabel}>
        {props.tone === undefined ? null : (
          <span className={styles.dot} data-tone={props.tone} aria-hidden />
        )}
        {props.label}
      </span>
      <span className={styles.tileValue} data-urgent={props.urgent === true}>
        {props.value}
      </span>
      <span className={styles.tileLine}>{props.line}</span>
    </button>
  );
}

// Tokens of the last 7 days, the busiest harnesses named.
function TokensTile({ now }: { now: number }) {
  const tokens = useTokens("day", now);
  const accounts = useApp((state) => state.accounts);
  const harnesses = useApp((state) => state.harnesses);
  const open = () => navigate({ name: "usage" });
  if (tokens === undefined || tokens === "failed") {
    return (
      <Tile
        label="Tokens, last 7 days"
        value="–"
        line={tokens === "failed" ? "Could not be read" : ""}
        open={open}
      />
    );
  }
  const byHarness = new Map<string, number>();
  for (const row of tokens.rows) {
    const harness = accounts.find((account) => account.id === row.accountId)?.harness;
    const name = harnesses.find((known) => known.harness === harness)?.name ?? harness ?? "Other";
    const used = row.inputTokens - row.cachedInputTokens + row.outputTokens;
    byHarness.set(name, (byHarness.get(name) ?? 0) + used);
  }
  const total = tokens.totals.reduce((sum, value) => sum + value, 0);
  const line = [...byHarness]
    .filter(([, used]) => used > 0)
    .toSorted((a, b) => b[1] - a[1])
    .slice(0, SHOWN_HARNESSES)
    .map(([name, used]) => `${name} ${compactCount(used)}`)
    .join(", ");
  return (
    <Tile
      label="Tokens, last 7 days"
      value={compactCount(total)}
      line={line === "" ? "None used" : line}
      open={open}
    />
  );
}

function Tiles(props: { asks: readonly Ask[]; items: Item[]; workers: Worker[]; now: number }) {
  const { asks, items, now } = props;
  const working = items.filter((item) => item.status === "working");
  const review = items
    .filter((item) => item.status === "review")
    .toSorted((a, b) => b.activityAt.localeCompare(a.activityAt));
  const oldest = asks.reduce((least, ask) => Math.min(least, ask.askedAt), now);
  const newest = review[0];
  return (
    <div className={styles.tiles}>
      <Tile
        label="Needs you"
        tone="attention"
        value={asks.length}
        urgent={asks.length > 0}
        line={asks.length === 0 ? "Nothing waiting" : `Oldest waiting ${waitedFor(oldest, now)}`}
        open={() => navigate({ name: "needs-you" })}
      />
      <Tile
        label="Working"
        tone="accent"
        value={working.length}
        line={
          props.workers.length === 0
            ? "No task at work"
            : props.workers.map((worker) => worker.name).join(", ")
        }
        open={() => showTasksTab("active")}
      />
      <Tile
        label="To review"
        tone="review"
        value={review.length}
        line={newest === undefined ? "Nothing to review" : `Newest ${ago(newest.activityAt, now)}`}
        open={() => showTasksTab("review")}
      />
      <TokensTile now={now} />
    </div>
  );
}

// With no department yet, Home offers one only after a task finishes, built from that task.
function Suggest({ items }: { items: Item[] }) {
  const hasTeam = useApp(
    (state) => state.chiefId !== undefined || Object.keys(state.departments).length > 0,
  );
  const finished = items
    .filter((item) => item.team === "solo" && (item.status === "review" || item.status === "done"))
    .toSorted((a, b) => b.activityAt.localeCompare(a.activityAt))[0];
  const prompt = useApp((state) =>
    finished === undefined ? undefined : (state.tasks[finished.id]?.task.prompt ?? finished.title),
  );
  if (hasTeam || finished === undefined) return null;
  return (
    <section className={styles.next} aria-label="Make a department">
      <Plus size={18} className={styles.nextIcon} aria-hidden />
      <span className={styles.nextText}>
        <span className={styles.nextLine}>
          A department can take on work like "{finished.title}": a lead plans it and hands parts to
          its people.
        </span>
      </span>
      <span className={styles.nextActions}>
        <Button
          onClick={() =>
            navigate({ name: "new-department", describe: `A team for work like this: ${prompt}` })
          }
        >
          Make this a department
        </Button>
      </span>
    </section>
  );
}

// One next step for a new user, the first tutorial not done; the full list is in Help.
function NextStep() {
  const hidden = useApp((state) => state.onboarding?.checklistHidden === true);
  const tutorial = useNextTutorial();
  if (hidden || tutorial === undefined) return null;
  return (
    <section className={styles.next} aria-labelledby="next-title">
      <GraduationCap size={18} className={styles.nextIcon} aria-hidden />
      <span className={styles.nextText}>
        <h2 id="next-title" className={styles.nextTitle}>
          Next step: {tutorial.title}
        </h2>
        <span className={styles.nextLine}>{tutorial.summary}</span>
      </span>
      <span className={styles.nextActions}>
        <Button variant="ghost" onClick={() => void saveOnboarding({ checklistHidden: true })}>
          Hide
        </Button>
        <Button variant="ghost" onClick={() => navigate({ name: "help" })}>
          All tutorials
        </Button>
        <Button variant="primary" onClick={() => void startTutorial(tutorial.id)}>
          Start tutorial
        </Button>
      </span>
    </section>
  );
}

// The screen the app opens on (D-150): the Describe box, then what needs you, what is at work and
// what to review at a glance, with Feed, upcoming runs and plan usage beside them.
export function HomeView() {
  const greeting = useGreeting();
  const now = useNow();
  const items = useTaskItems(now).filter((item) => item.goalId === undefined);
  const asks = useAsks();
  const workers = useWorkers(items.filter((item) => item.status === "working"));
  const started = items.length > 0;
  return (
    <section className={styles.page} aria-labelledby="home-title">
      <div className={styles.column}>
        <header className={styles.header}>
          <h1 id="home-title" className={styles.title}>
            {greeting}
          </h1>
          <p className={styles.summary}>
            <StatusLine items={items} workers={workers} />
          </p>
        </header>
        <NextStep />
        <Composer home />
        <DamagedHistory />
        <StoppedTasksCard />
        <UsagePauses />
        <LimitStops />
        <Suggest items={items} />
        {started ? <Tiles asks={asks} items={items} workers={workers} now={now} /> : null}
        <div className={styles.grid}>
          <div className={styles.main}>
            <NeedsYouCard asks={asks} now={now} />
            {started ? <TasksCard items={items} now={now} /> : null}
            {started ? <ActivityCard now={now} /> : null}
          </div>
          <div className={styles.side}>
            <FeedCard now={now} />
            <UpcomingRunsCard />
            <PlanUsageCard />
          </div>
        </div>
      </div>
    </section>
  );
}
