import type { AnsweredRequest, AnsweredType } from "@office-town/contract";
import { CircleAlert, History } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../../api/client.ts";
import { navigate, useApp } from "../../store/app-store.ts";
import { forSession, useKept } from "../../store/kept.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { Button } from "../../ui/Button.tsx";
import { EmptyState, NoMatch } from "../../ui/EmptyState.tsx";
import { ago, taskName } from "../../ui/format.ts";
import { SearchBox } from "../../ui/SearchBox.tsx";
import { TabRow } from "../../ui/TabRow.tsx";
import { Exchange } from "../requests/Exchange.tsx";
import styles from "./AnsweredList.module.css";

type Shown = "all" | AnsweredType;

const TYPES: { value: Shown; label: string }[] = [
  { value: "all", label: "All" },
  { value: "decisions", label: "Plans and teams" },
  { value: "question", label: "Questions" },
  { value: "approval", label: "Approvals" },
];

const KIND: Record<AnsweredType, string> = {
  decisions: "Decision",
  question: "Question",
  approval: "Approval",
};

const SEARCH_AFTER_MS = 250;
const TYPE = forSession<Shown>("needs-you.answered-type", "all");
const SEARCH = forSession("needs-you.answered-search", "");

interface Loaded {
  items: AnsweredRequest[];
  more: boolean;
}

function AnsweredRow({ item, now }: { item: AnsweredRequest; now: number }) {
  const agent = useApp((state) => state.agents[item.agentId]);
  const task = useApp((state) => state.tasks[item.taskId]?.task);
  const name = agent?.name ?? "An agent";
  return (
    <li className={styles.row}>
      <div className={styles.head}>
        <span className={styles.kind} data-kind={item.type}>
          {KIND[item.type]}
        </span>
        <Avatar name={name} colour={agent?.colour ?? "#8f897f"} size={20} />
        <span className={styles.what}>
          <span className={styles.who}>
            <strong>{name}</strong> {item.want}
            {task === undefined ? null : " in"}
          </span>
          {task === undefined ? null : (
            <button
              type="button"
              className={styles.task}
              title={taskName(task)}
              onClick={() => navigate({ name: "task", taskId: item.taskId })}
            >
              {taskName(task)}
            </button>
          )}
        </span>
        <time className={styles.age} dateTime={item.answeredAt}>
          {ago(item.answeredAt, now)}
        </time>
      </div>
      <Exchange lines={item.exchange} more={item.more} className={styles.exchange} />
    </li>
  );
}

// What the user answered before, newest first, a page at a time from the core (D-148).
export function AnsweredList({ waitingCount }: { waitingCount: number }) {
  const [type, setType] = useKept(TYPE);
  const [search, setSearch] = useKept(SEARCH);
  const [asked, setAsked] = useState(search.trim());
  const [loaded, setLoaded] = useState<Loaded>();
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const now = Date.now();

  useEffect(() => {
    const timer = setTimeout(() => setAsked(search.trim()), SEARCH_AFTER_MS);
    return () => clearTimeout(timer);
  }, [search]);

  // Read again when one is answered, so it joins the top of the list.
  // biome-ignore lint/correctness/useExhaustiveDependencies: waitingCount and attempt only trigger a read
  useEffect(() => {
    let current = true;
    setFailed(false);
    api
      .answeredRequests({
        ...(type === "all" ? {} : { type }),
        ...(asked === "" ? {} : { search: asked }),
      })
      .then((page) => {
        if (current) setLoaded(page);
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [type, asked, waitingCount, attempt]);

  const loadMore = () => {
    const last = loaded?.items.at(-1);
    if (last === undefined) return;
    setLoadingMore(true);
    api
      .answeredRequests({
        before: last.id,
        ...(type === "all" ? {} : { type }),
        ...(asked === "" ? {} : { search: asked }),
      })
      .then((page) =>
        setLoaded((now) =>
          now === undefined ? page : { items: [...now.items, ...page.items], more: page.more },
        ),
      )
      .catch(() => setFailed(true))
      .finally(() => setLoadingMore(false));
  };

  const narrowed = type !== "all" || asked !== "";
  return (
    <div className={styles.list}>
      <div className={styles.tools}>
        <TabRow label="Show" tabs={TYPES} value={type} onChange={setType} />
        <div className={styles.search}>
          <SearchBox
            value={search}
            onChange={setSearch}
            label="Search what you answered"
            placeholder="Search questions and answers"
          />
        </div>
      </div>
      {failed ? (
        <EmptyState icon={CircleAlert} title="Answered requests could not be read" tone="bad">
          <Button onClick={() => setAttempt(attempt + 1)}>Try again</Button>
        </EmptyState>
      ) : loaded === undefined ? null : loaded.items.length === 0 ? (
        narrowed ? (
          <NoMatch />
        ) : (
          <EmptyState
            icon={History}
            title="Nothing answered yet"
            hint="Questions and approvals you answer are kept here with their task."
          />
        )
      ) : (
        <>
          <ul className={styles.rows}>
            {loaded.items.map((item) => (
              <AnsweredRow key={item.id} item={item} now={now} />
            ))}
          </ul>
          {loaded.more ? (
            <Button className={styles.more} disabled={loadingMore} onClick={loadMore}>
              Show more
            </Button>
          ) : null}
        </>
      )}
    </div>
  );
}
