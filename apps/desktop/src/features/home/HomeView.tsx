import { GraduationCap, Plus } from "lucide-react";
import { Fragment } from "react";
import { nameOf } from "../../store/agent-names.ts";
import { navigate, useApp } from "../../store/app-store.ts";
import { Button } from "../../ui/Button.tsx";
import card from "../../ui/Card.module.css";
import { Fact, Facts } from "../../ui/Facts.tsx";
import { useNow } from "../../ui/use-now.ts";
import { UpcomingRunsCard } from "../automations/UpcomingRunsCard.tsx";
import { useNewPosts } from "../feed/feed.ts";
import { useAsks } from "../needs-you/use-asks.ts";
import { Composer } from "../new-task/Composer.tsx";
import { selectAgent, selectRoom } from "../office/office-state.ts";
import { saveOnboarding } from "../onboarding/onboarding.ts";
import { useNextTutorial } from "../onboarding/TutorialList.tsx";
import { startTutorial } from "../onboarding/tutorial-state.ts";
import { isReady, useHarnessStatuses } from "../providers/providers.ts";
import { openStarter, StarterRows } from "../starters/StarterList.tsx";
import { startersFor } from "../starters/starters.ts";
import { showTasksTab } from "../tasks/TasksView.tsx";
import type { Item, RowStatus } from "../tasks/task-list.ts";
import { useTaskItems } from "../tasks/use-items.ts";
import { useToReview } from "../tasks/use-task-search.ts";
import { LimitStops } from "../usage/LimitStops.tsx";
import { PlanUsageCard } from "../usage/PlanUsageCard.tsx";
import { UsagePauses } from "../usage/UsagePauses.tsx";
import { ActivityCard } from "./ActivityCard.tsx";
import { DamagedHistory } from "./DamagedHistory.tsx";
import { FeedCard } from "./FeedCard.tsx";
import { useGreeting } from "./greeting.ts";
import styles from "./Home.module.css";
import { NeedsYouCard } from "./NeedsYouCard.tsx";
import { StoppedTasksCard } from "./StoppedTasksCard.tsx";
import { TasksCard } from "./TasksCard.tsx";

// Names shown before the rest fold into "and N more".
const SHOWN_WORKERS = 2;
// Home stays small until this many tasks: the box, two jobs to start from and your tasks.
const SETTLED_AT = 5;
const NEXT_JOBS = 2;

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

// What the first tasks can run on.
function ReadyLine() {
  const harnesses = useApp((state) => state.harnesses);
  const statuses = useHarnessStatuses();
  const names = harnesses
    .filter(({ harness }) => isReady(statuses?.[harness]))
    .map(({ name }) => name);
  if (names.length === 0) return <>What do you need done?</>;
  return (
    <>
      {new Intl.ListFormat("en").format(names)} {names.length === 1 ? "is" : "are"} ready.
    </>
  );
}

// Who is working, then counts that each open their list; tasks are counted as the Tasks tabs
// count them. With nothing going on, an invitation to start one.
function StatusLine({
  items,
  workers,
  toReview,
}: {
  items: Item[];
  workers: Worker[];
  toReview: number;
}) {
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
      count: toReview,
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
    return hasTeam ? <>Your team is free for a new task.</> : <ReadyLine />;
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

// The last finished task a department could take on, for someone who has none yet.
function useDepartmentIdea(items: Item[]): Item | undefined {
  const hasTeam = useApp(
    (state) => state.chiefId !== undefined || Object.keys(state.departments).length > 0,
  );
  if (hasTeam) return undefined;
  return items
    .filter((item) => item.team === "solo" && (item.status === "review" || item.status === "done"))
    .toSorted((a, b) => b.activityAt.localeCompare(a.activityAt))[0];
}

function DepartmentIdea({ from }: { from: Item }) {
  const prompt = useApp((state) => state.tasks[from.id]?.task.prompt ?? from.title);
  return (
    <section className={styles.next} aria-label="Make a department">
      <Plus size={18} className={styles.nextIcon} aria-hidden />
      <span className={styles.nextText}>
        <span className={styles.nextLine}>
          A department can take on work like "{from.title}": a lead plans it and hands parts to its
          people.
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

// One next step at a time: a department from their own work first, then the tutorials in order.
function NextStep({ items }: { items: Item[] }) {
  const idea = useDepartmentIdea(items);
  const hidden = useApp((state) => state.onboarding?.checklistHidden === true);
  const tutorial = useNextTutorial();
  if (idea !== undefined) return <DepartmentIdea from={idea} />;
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

// Two jobs that fit what the user said they do, for the first few tasks.
function FirstJobs() {
  const purpose = useApp((state) => state.onboarding?.purpose ?? "software");
  return (
    <section className={styles.jobs} aria-labelledby="home-jobs">
      <div className={styles.jobsHead}>
        <h2 id="home-jobs" className={card.title}>
          Jobs to start with
        </h2>
        <button type="button" className={card.link} onClick={() => navigate({ name: "new-task" })}>
          See all
        </button>
      </div>
      <StarterRows starters={startersFor(purpose).slice(0, NEXT_JOBS)} onPick={openStarter} />
    </section>
  );
}

// The screen the app opens on (D-150): the Describe box, then what needs you and your tasks, with
// Feed, upcoming runs and plan usage beside them once there is enough work for them to say.
export function HomeView() {
  const greeting = useGreeting();
  const now = useNow();
  const items = useTaskItems(now).filter((item) => item.goalId === undefined);
  const toReview = useToReview(items.filter((item) => item.status === "review").length);
  const asks = useAsks();
  const workers = useWorkers(items.filter((item) => item.status === "working"));
  const settled = items.length >= SETTLED_AT;
  return (
    <section className={styles.page} aria-labelledby="home-title">
      <div className={styles.column}>
        <header className={styles.header}>
          <h1 id="home-title" className={styles.title}>
            {greeting}
          </h1>
          <p className={styles.summary}>
            <StatusLine items={items} workers={workers} toReview={toReview} />
          </p>
        </header>
        <Composer home />
        <DamagedHistory />
        <StoppedTasksCard />
        <UsagePauses />
        <LimitStops />
        <NeedsYouCard asks={asks} now={now} />
        {settled ? null : <FirstJobs />}
        <div className={styles.grid}>
          {items.length === 0 ? null : (
            <div className={styles.main}>
              <TasksCard items={items} toReview={toReview} now={now} />
              {settled ? <ActivityCard now={now} /> : null}
            </div>
          )}
          {settled ? (
            <div className={styles.side}>
              <FeedCard now={now} />
              <UpcomingRunsCard />
              <PlanUsageCard />
            </div>
          ) : null}
        </div>
        {settled ? <NextStep items={items} /> : null}
      </div>
    </section>
  );
}
