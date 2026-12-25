import type {
  AnsweredPage,
  AnsweredQuery,
  AnsweredRequest,
  AnsweredType,
} from "@office-town/contract";
import { CircleAlert, History } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../../api/client.ts";
import { nameAndKind } from "../../store/agent-names.ts";
import { navigate, useApp } from "../../store/app-store.ts";
import { forSession, useKept } from "../../store/kept.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { Button } from "../../ui/Button.tsx";
import { ChoiceMenu } from "../../ui/ChoiceMenu.tsx";
import { ClearFilters } from "../../ui/ClearFilters.tsx";
import { EmptyState, NoMatch } from "../../ui/EmptyState.tsx";
import { FilterBar } from "../../ui/FilterBar.tsx";
import { ago, taskName } from "../../ui/format.ts";
import { Notice } from "../../ui/Notice.tsx";
import { SearchBox } from "../../ui/SearchBox.tsx";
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
  // The search the rows were read for, so a page read for an older one is dropped.
  key: string;
  items: AnsweredRequest[];
  more: boolean;
}

// A fresh first page over what is shown: the pages read further down stay, without a row twice.
// Where more than a page arrived since, only the first page is kept, so none is skipped.
function withFirstPage(shown: Loaded, page: AnsweredPage): Loaded {
  const last = page.items.at(-1);
  const joinAt = last === undefined ? -1 : shown.items.findIndex((item) => item.id === last.id);
  if (!page.more || joinAt === -1) return { key: shown.key, ...page };
  const ids = new Set(page.items.map((item) => item.id));
  return {
    key: shown.key,
    items: [...page.items, ...shown.items.slice(joinAt + 1).filter((item) => !ids.has(item.id))],
    more: shown.more,
  };
}

function AnsweredRow({ item, now }: { item: AnsweredRequest; now: number }) {
  const agent = useApp((state) => state.agents[item.agentId]);
  const task = useApp((state) => state.tasks[item.taskId]?.task);
  const name = agent === undefined ? "An agent" : nameAndKind(agent);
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
  // Which read failed: the first page, or a page further down. Rows already shown stay.
  const [failed, setFailed] = useState<"first" | "more">();
  const [loadingMore, setLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const now = Date.now();
  const query: AnsweredQuery = {
    ...(type === "all" ? {} : { type }),
    ...(asked === "" ? {} : { search: asked }),
  };
  const key = `${type}:${asked}`;
  const shownKey = useRef(key);
  shownKey.current = key;

  useEffect(() => {
    const timer = setTimeout(() => setAsked(search.trim()), SEARCH_AFTER_MS);
    return () => clearTimeout(timer);
  }, [search]);

  // Read again when one is answered, so it joins the top of the list.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key names the query; waitingCount and attempt only trigger a read
  useEffect(() => {
    let current = true;
    api
      .answeredRequests(query)
      .then((page) => {
        if (!current) return;
        setFailed(undefined);
        setLoaded((shown) => (shown?.key === key ? withFirstPage(shown, page) : { key, ...page }));
      })
      .catch(() => {
        if (current) setFailed("first");
      });
    return () => {
      current = false;
    };
  }, [key, waitingCount, attempt]);

  const loadMore = () => {
    const last = loaded?.items.at(-1);
    if (loaded === undefined || last === undefined) return;
    const readFor = loaded.key;
    setLoadingMore(true);
    setFailed(undefined);
    api
      .answeredRequests({ ...query, before: last.id })
      .then((page) =>
        setLoaded((shown) => {
          // The search changed, or the list was read again past this page, while it was read.
          if (shown?.key !== readFor || shown.items.at(-1)?.id !== last.id) return shown;
          const ids = new Set(shown.items.map((item) => item.id));
          return {
            key: shown.key,
            items: [...shown.items, ...page.items.filter((item) => !ids.has(item.id))],
            more: page.more,
          };
        }),
      )
      .catch(() => {
        if (shownKey.current === readFor) setFailed("more");
      })
      .finally(() => setLoadingMore(false));
  };

  const narrowed = type !== "all" || asked !== "";
  return (
    <div className={styles.list}>
      <FilterBar>
        <SearchBox
          value={search}
          onChange={setSearch}
          label="Search what you answered"
          placeholder="Search questions and answers"
        />
        <ChoiceMenu label="Type" value={type} choices={TYPES} onChange={setType} />
        <ClearFilters
          shown={search !== "" || type !== "all"}
          onClear={() => {
            setSearch("");
            setType("all");
          }}
        />
      </FilterBar>
      {failed !== undefined && loaded?.key !== key ? (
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
          {failed === undefined ? null : (
            <Notice
              tone="bad"
              title={
                failed === "more"
                  ? "More answers could not be read"
                  : "The newest answers could not be read"
              }
              actions={
                <Button onClick={() => (failed === "more" ? loadMore() : setAttempt(attempt + 1))}>
                  Try again
                </Button>
              }
            />
          )}
          {loaded.more && loaded.key === key && failed !== "more" ? (
            <Button className={styles.more} disabled={loadingMore} onClick={loadMore}>
              Show more
            </Button>
          ) : null}
        </>
      )}
    </div>
  );
}
