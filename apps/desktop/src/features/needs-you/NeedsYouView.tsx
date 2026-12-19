import type { UserRequestEvent } from "@office-town/contract";
import { Check, CheckCheck, ChevronDown, Clock } from "lucide-react";
import { Tabs } from "radix-ui";
import { useEffect, useMemo, useState } from "react";
import { api } from "../../api/client.ts";
import { useLevel, useSessionAgent } from "../../store/agents.ts";
import { navigate } from "../../store/app-store.ts";
import {
  forSession,
  type Keep,
  oneOf,
  useKept,
  useKeptScroll,
  writeKept,
} from "../../store/kept.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { AUTONOMY } from "../../ui/autonomy.ts";
import { Button } from "../../ui/Button.tsx";
import { ChoiceMenu } from "../../ui/ChoiceMenu.tsx";
import { ClearFilters } from "../../ui/ClearFilters.tsx";
import { Count } from "../../ui/Count.tsx";
import { EmptyState, NoMatch } from "../../ui/EmptyState.tsx";
import { Fact, Facts } from "../../ui/Facts.tsx";
import page from "../../ui/Page.module.css";
import { PageHeader } from "../../ui/PageHeader.tsx";
import tabs from "../../ui/PageTabs.module.css";
import { SearchBox } from "../../ui/SearchBox.tsx";
import { TabRow } from "../../ui/TabRow.tsx";
import { GoneModelRuns, useGoneModelRuns } from "../automations/GoneModelRuns.tsx";
import { RequestCard } from "../requests/RequestCard.tsx";
import { RequestContext } from "../requests/RequestContext.tsx";
import { LimitStops } from "../usage/LimitStops.tsx";
import { UsagePauses } from "../usage/UsagePauses.tsx";
import { AnsweredList } from "./AnsweredList.tsx";
import { type BulkAnswer, BulkConfirm } from "./BulkConfirm.tsx";
import styles from "./NeedsYouView.module.css";
import {
  type Ask,
  type Filters,
  filterAsks,
  type Group,
  type GroupBy,
  groupAsks,
  isDecision,
  KIND_LABEL,
  NO_FILTERS,
  ofType,
  type TypeFilter,
  typeCounts,
  waitedFor,
} from "./queue.ts";
import { useAsks } from "./use-asks.ts";

const PAGE = 25;
// Fewer requests than this show only the tabs and search.
const FILTERS_FROM = 6;
const GROUP_PAGE = 10;
const HOUR = 3_600_000;

const GROUP_BY: { value: GroupBy; label: string }[] = [
  { value: "task", label: "Task" },
  { value: "department", label: "Department" },
  { value: "workspace", label: "Workspace" },
  { value: "agent", label: "Agent" },
  { value: "type", label: "Type" },
];

const TYPES: { value: TypeFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "decisions", label: "Plans and teams" },
  { value: "question", label: "Questions" },
  { value: "approval", label: "Approvals" },
];

// A tab with nothing in it and no other filter on is good news, not a failed search.
const EMPTY_TYPE: Record<TypeFilter, string> = {
  all: "You're all caught up",
  decisions: "No plans or teams to approve",
  question: "No questions are waiting for you",
  approval: "No approvals are waiting for you",
};

// Grouping by task is the default (D-57).
const GROUPED_BY: Keep<GroupBy> = {
  name: "needs-you.group-by",
  lasts: "saved",
  start: "task",
  parse: oneOf(GROUP_BY.map((choice) => choice.value)),
};
const NONE: ReadonlySet<string> = new Set();
const FILTERS = forSession("needs-you.filters", NO_FILTERS);
const OLDER_THAN_HOUR = forSession("needs-you.older-than-hour", false);
const FOLDED = forSession("needs-you.folded", NONE);
const SHOWN = forSession<Record<string, number>>("needs-you.shown", {});
const GROUPS_SHOWN = forSession("needs-you.groups-shown", GROUP_PAGE);
const OPEN_KEY = forSession<string | undefined>("needs-you.open", undefined);
const PICKED = forSession("needs-you.picked", NONE);
// Past answers are a second list, read from the core a page at a time (D-148).
const VIEW = forSession<"waiting" | "answered">("needs-you.view", "waiting");

// One request opened in the waiting list, as from Home, with nothing filtering it out.
export function showAsk(key: string): void {
  writeKept(VIEW, "waiting");
  writeKept(FILTERS, NO_FILTERS);
  writeKept(OLDER_THAN_HOUR, false);
  writeKept(FOLDED, NONE);
  writeKept(OPEN_KEY, key);
  navigate({ name: "needs-you" });
}

function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

// Under Manual, a link to where the level is set; nothing that restates the card (a3-17).
function LevelNote({ event }: { event: UserRequestEvent }) {
  const agent = useSessionAgent(event.sessionId);
  const level = useLevel(agent?.record);
  const departmentId = agent?.record.departmentId;
  if (event.type !== "permission.requested") return null;
  if (level !== "supervised") {
    return <p className={styles.levelNote}>It wants to change a read-only folder.</p>;
  }
  if (departmentId === undefined) return null;
  return (
    <p className={styles.levelNote}>
      <button
        type="button"
        className={styles.link}
        onClick={() => navigate({ name: "department", departmentId })}
      >
        Permissions: {AUTONOMY[level].label}
      </button>
    </p>
  );
}

interface AskRowProps {
  ask: Ask;
  now: number;
  open: boolean;
  selected: boolean;
  onToggle: () => void;
  onSelect: (selected: boolean) => void;
}

function AskRow({ ask, now, open, selected, onToggle, onSelect }: AskRowProps) {
  const old = now - ask.askedAt > HOUR;
  return (
    <li className={styles.row} data-open={open}>
      <div className={styles.line}>
        {ask.kind === "approval" ? (
          <input
            type="checkbox"
            className={styles.check}
            checked={selected}
            aria-label={`Select: ${ask.title}`}
            onChange={(change) => onSelect(change.target.checked)}
          />
        ) : (
          <span className={styles.check} aria-hidden />
        )}
        <button type="button" className={styles.summary} aria-expanded={open} onClick={onToggle}>
          <span className={styles.kind} data-kind={ask.kind}>
            {KIND_LABEL[ask.kind]}
          </span>
          <span className={styles.what}>
            <span className={styles.title}>{ask.title}</span>
            {ask.detail === undefined ? null : <span className={styles.detail}>{ask.detail}</span>}
          </span>
          <span className={styles.who}>
            <Avatar name={ask.agentName} colour={ask.agentColour ?? "#8f897f"} size={20} />
            <span className={styles.whoName}>{ask.agentName}</span>
          </span>
          <span className={styles.age} data-old={old}>
            {waitedFor(ask.askedAt, now)}
          </span>
        </button>
      </div>
      {open ? (
        <div className={styles.open} data-queue>
          <RequestCard
            event={ask.event}
            context={
              <>
                <RequestContext sessionId={ask.event.sessionId} />
                <LevelNote event={ask.event} />
              </>
            }
          />
        </div>
      ) : null}
    </li>
  );
}

interface GroupSectionProps {
  group: Group;
  by: GroupBy;
  now: number;
  folded: boolean;
  shown: number;
  openKey: string | undefined;
  selected: ReadonlySet<string>;
  onFold: () => void;
  onMore: () => void;
  onOpen: (key: string) => void;
  onSelect: (key: string, selected: boolean) => void;
  onBulk: (answer: BulkAnswer) => void;
}

function GroupSection(props: GroupSectionProps) {
  const { group, by, now, folded, shown, openKey, selected, onBulk } = props;
  const approvals = group.approvals.length;
  const scope = by === "type" ? group.name.toLowerCase() : `"${group.name}"`;
  return (
    <section className={styles.group} aria-label={group.name}>
      <header className={styles.groupHead}>
        <button
          type="button"
          className={styles.fold}
          aria-expanded={!folded}
          aria-label={folded ? `Show ${group.name}` : `Fold ${group.name}`}
          onClick={props.onFold}
        >
          <ChevronDown size={16} aria-hidden data-folded={folded} />
        </button>
        {group.colour === undefined ? null : (
          <span className={styles.swatch} style={{ background: group.colour }} aria-hidden />
        )}
        <div className={styles.groupName}>
          <span className={styles.groupTitle}>{group.name}</span>
          <span className={styles.groupMeta}>{group.meta}</span>
        </div>
        <span className={styles.waiting}>
          <Facts>
            <Fact count={group.asks.length}>
              {group.asks.length === 1 ? "request" : "requests"}
            </Fact>
            <Fact>Oldest {waitedFor(group.oldestAt, now)}</Fact>
          </Facts>
        </span>
        {approvals === 0 ? null : (
          <div className={styles.groupActions}>
            <Button
              variant="ghost"
              onClick={() => onBulk({ decision: "reject", asks: group.approvals, scope })}
            >
              Deny all
            </Button>
            <Button onClick={() => onBulk({ decision: "allow", asks: group.approvals, scope })}>
              Allow all {approvals}
            </Button>
          </div>
        )}
      </header>
      {folded ? null : (
        <>
          <ul className={styles.rows}>
            {group.asks.slice(0, shown).map((ask) => (
              <AskRow
                key={ask.key}
                ask={ask}
                now={now}
                open={openKey === ask.key}
                selected={selected.has(ask.key)}
                onToggle={() => props.onOpen(ask.key)}
                onSelect={(next) => props.onSelect(ask.key, next)}
              />
            ))}
          </ul>
          {group.asks.length > shown ? (
            <div className={styles.more}>
              <Button variant="ghost" onClick={props.onMore}>
                Show {Math.min(PAGE, group.asks.length - shown)} more of {group.asks.length - shown}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

// Grouped by task by default, most urgent first, filtered and answered in bulk (D-57).
export function NeedsYouView() {
  const asks = useAsks();
  const now = useNow();

  const [by, setBy] = useKept(GROUPED_BY);
  const [filters, setFilters] = useKept(FILTERS);
  const [olderThanHour, setOlderThanHour] = useKept(OLDER_THAN_HOUR);
  const [folded, setFolded] = useKept(FOLDED);
  const [shown, setShown] = useKept(SHOWN);
  const [groupsShown, setGroupsShown] = useKept(GROUPS_SHOWN);
  const [openKey, setOpenKey] = useKept(OPEN_KEY);
  const [picked, setPicked] = useKept(PICKED);
  const [view, setView] = useKept(VIEW);
  const scroll = useKeptScroll("needs-you");
  const [bulk, setBulk] = useState<BulkAnswer>();
  const [notice, setNotice] = useState<string>();

  const askedBefore = olderThanHour ? now - HOUR : undefined;
  const narrowed = useMemo(
    () => filterAsks(asks, { ...filters, askedBefore }),
    [asks, filters, askedBefore],
  );
  const counts = typeCounts(narrowed);
  const visible = ofType(narrowed, filters.type);
  const groups = groupAsks(visible, by);
  const oldCount = filterAsks(asks, { ...filters, askedBefore: now - HOUR }).length;
  const narrowing = olderThanHour || JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);
  // As on the other lists, the tab stays as it is.
  const filtering =
    olderThanHour || JSON.stringify({ ...filters, type: "all" }) !== JSON.stringify(NO_FILTERS);
  const visibleApprovals = visible.filter((ask) => ask.kind === "approval");
  // Answered requests leave the queue; a pick of one is dropped with it.
  const selected = asks.filter((ask) => ask.kind === "approval" && picked.has(ask.key));
  const selectedKeys = new Set(selected.map((ask) => ask.key));

  const options = (read: (ask: Ask) => [string | undefined, string]) =>
    [...new Map(asks.map(read).filter(([id]) => id !== undefined)).entries()].sort((a, b) =>
      a[1].localeCompare(b[1]),
    );
  const departmentOptions = options((ask) => [ask.departmentId, ask.departmentName]);
  const workspaceOptions = options((ask) => [ask.workspaceId, ask.workspaceName]);
  const harnessOptions = options((ask) => [ask.harness, ask.harness]);

  const decisions = asks.filter((ask) => isDecision(ask.kind)).length;
  const taskCount = new Set(asks.map((ask) => ask.taskId)).size;
  const oldest = asks.reduce((least, ask) => Math.min(least, ask.askedAt), now);
  // Automations waiting for a model are not requests, but they wait for the user all the same.
  const held = useGoneModelRuns().length;
  const waiting = asks.length + held;
  const heldFact =
    held === 0 ? null : (
      <Fact count={held} urgent>
        {held === 1 ? "automation needs" : "automations need"} another model
      </Fact>
    );

  const update = (change: Partial<Filters>) => {
    setFilters({ ...filters, ...change });
    setGroupsShown(GROUP_PAGE);
  };
  const chooseBy = (value: GroupBy) => {
    setBy(value);
    setFolded(new Set());
    setShown({});
    setGroupsShown(GROUP_PAGE);
  };
  const select = (key: string, next: boolean) => {
    const copy = new Set(picked);
    if (next) copy.add(key);
    else copy.delete(key);
    setPicked(copy);
  };
  const answered = (decision: BulkAnswer["decision"], count: number, skipped: number) => {
    setBulk(undefined);
    setPicked(new Set());
    const verb = decision === "allow" ? "Allowed" : "Denied";
    setNotice(
      skipped === 0
        ? `${verb} ${plural(count, "request", "requests")}.`
        : `${verb} ${count}. ${skipped} ${skipped === 1 ? "was" : "were"} skipped: already answered, or their agent had stopped.`,
    );
  };

  return (
    <section
      ref={scroll.ref}
      onScroll={scroll.onScroll}
      className={`${page.page} ${styles.page}`}
      aria-labelledby="needs-you-title"
    >
      <div className={styles.column}>
        <PageHeader
          id="needs-you-title"
          title="Needs you"
          lead={
            waiting === 0 ? (
              "No requests are waiting for you."
            ) : asks.length === 0 ? (
              <Facts>{heldFact}</Facts>
            ) : (
              <Facts>
                <Fact count={asks.length} urgent>
                  {asks.length === 1 ? "request" : "requests"} across
                  <Count value={taskCount} />
                  {taskCount === 1 ? "task" : "tasks"}
                </Fact>
                {decisions === 0 ? null : (
                  <Fact count={decisions}>
                    {decisions === 1 ? "plan or team" : "plans or teams"} to approve
                  </Fact>
                )}
                {heldFact}
                <Fact>Oldest waiting {waitedFor(oldest, now)}</Fact>
              </Facts>
            )
          }
        />

        <Tabs.Root
          value={view}
          onValueChange={(next) => setView(next === "answered" ? "answered" : "waiting")}
        >
          <Tabs.List className={tabs.tabs} aria-label="Requests">
            <Tabs.Trigger value="waiting" className={tabs.tab}>
              <Clock size={16} aria-hidden />
              Waiting
              {waiting === 0 ? null : <Count value={waiting} tone="urgent" />}
            </Tabs.Trigger>
            <Tabs.Trigger value="answered" className={tabs.tab}>
              <Check size={16} className={styles.answeredIcon} aria-hidden />
              Answered
            </Tabs.Trigger>
          </Tabs.List>
          <Tabs.Content value={view} className={tabs.panel}>
            <UsagePauses title="Paused near a plan limit" />
            <LimitStops title="Stopped at a plan limit" />
            <GoneModelRuns />

            {notice === undefined ? null : (
              <p className={styles.notice} role="status">
                {notice}
                <button
                  type="button"
                  className={`${styles.link} ${styles.dismiss}`}
                  onClick={() => setNotice(undefined)}
                >
                  Dismiss
                </button>
              </p>
            )}

            {view === "answered" ? (
              <AnsweredList waitingCount={asks.length} />
            ) : (
              <>
                {asks.length === 0 ? null : (
                  <div className={styles.tools}>
                    <div className={styles.tabsRow}>
                      <TabRow
                        label="Show"
                        tabs={TYPES.map((choice) => ({ ...choice, count: counts[choice.value] }))}
                        value={filters.type}
                        onChange={(type) => update({ type })}
                      />
                    </div>
                    <div className={styles.filters}>
                      <SearchBox
                        value={filters.query}
                        onChange={(value) => update({ query: value })}
                        label="Search what needs you"
                        placeholder="Search requests, tasks, agents, commands"
                      />
                      {/* Search alone can match nothing, so this shows with or without the filters. */}
                      <ClearFilters
                        shown={filtering}
                        onClear={() => {
                          setFilters({ ...NO_FILTERS, type: filters.type });
                          setOlderThanHour(false);
                        }}
                      />
                      {/* A few requests need no filters (a3-15). */}
                      {asks.length < FILTERS_FROM ? null : (
                        <>
                          <FilterSelect
                            label="Workspace"
                            value={filters.workspaceId}
                            options={workspaceOptions}
                            onChange={(workspaceId) => update({ workspaceId })}
                          />
                          <FilterSelect
                            label="Department"
                            value={filters.departmentId}
                            options={departmentOptions}
                            onChange={(departmentId) => update({ departmentId })}
                          />
                          <FilterSelect
                            label="Provider"
                            value={filters.harness}
                            options={harnessOptions}
                            onChange={(harness) => update({ harness })}
                          />
                          <ChoiceMenu
                            label="Waiting"
                            value={olderThanHour ? "hour" : "any"}
                            choices={[
                              { value: "any", label: "Any time" },
                              { value: "hour", label: `Over 1 h (${oldCount})` },
                            ]}
                            onChange={(value) => setOlderThanHour(value === "hour")}
                          />
                          <span className={styles.spacer} />
                          <ChoiceMenu
                            label="Group by"
                            value={by}
                            choices={GROUP_BY}
                            onChange={chooseBy}
                          />
                        </>
                      )}
                    </div>
                    {narrowing && visibleApprovals.length > 0 ? (
                      <div className={styles.filteredBar}>
                        <span>
                          {plural(visibleApprovals.length, "approval matches", "approvals match")}
                        </span>
                        <div className={styles.groupActions}>
                          <Button
                            onClick={() =>
                              setBulk({
                                decision: "reject",
                                asks: visibleApprovals,
                                scope: "filtered",
                              })
                            }
                          >
                            Deny {visibleApprovals.length}
                          </Button>
                          <Button
                            variant="primary"
                            onClick={() =>
                              setBulk({
                                decision: "allow",
                                asks: visibleApprovals,
                                scope: "filtered",
                              })
                            }
                          >
                            Allow {visibleApprovals.length}
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                )}

                {waiting === 0 ? (
                  <EmptyState
                    icon={CheckCheck}
                    title="You're all caught up"
                    hint="Questions and approvals from your agents show up here."
                    tone="good"
                  />
                ) : asks.length === 0 || visible.length > 0 ? null : filtering ? (
                  <NoMatch />
                ) : (
                  <EmptyState icon={CheckCheck} title={EMPTY_TYPE[filters.type]} tone="good" />
                )}

                <div className={styles.groups}>
                  {groups.slice(0, groupsShown).map((group) => (
                    <GroupSection
                      key={group.key}
                      group={group}
                      by={by}
                      now={now}
                      folded={folded.has(group.key)}
                      shown={shown[group.key] ?? PAGE}
                      openKey={openKey}
                      selected={selectedKeys}
                      onFold={() => {
                        const copy = new Set(folded);
                        if (copy.has(group.key)) copy.delete(group.key);
                        else copy.add(group.key);
                        setFolded(copy);
                      }}
                      onMore={() =>
                        setShown({ ...shown, [group.key]: (shown[group.key] ?? PAGE) + PAGE })
                      }
                      onOpen={(key) => setOpenKey(openKey === key ? undefined : key)}
                      onSelect={select}
                      onBulk={setBulk}
                    />
                  ))}
                  {groups.length > groupsShown ? (
                    <Button
                      className={styles.moreGroups}
                      onClick={() => setGroupsShown(groupsShown + GROUP_PAGE)}
                    >
                      Show {Math.min(GROUP_PAGE, groups.length - groupsShown)} more of{" "}
                      {groups.length - groupsShown} groups (
                      {groups.slice(groupsShown).reduce((sum, group) => sum + group.asks.length, 0)}{" "}
                      requests)
                    </Button>
                  ) : null}
                </div>
              </>
            )}
          </Tabs.Content>
        </Tabs.Root>
      </div>

      {selected.length === 0 || view === "answered" ? null : (
        <section className={styles.selection} aria-label="Selected approvals">
          <span className={styles.selectionText}>
            {plural(selected.length, "approval", "approvals")} selected
          </span>
          <button type="button" className={styles.clear} onClick={() => setPicked(new Set())}>
            Clear
          </button>
          <Button
            onClick={() => setBulk({ decision: "reject", asks: selected, scope: "selected" })}
          >
            Deny {selected.length}
          </Button>
          <Button
            variant="primary"
            onClick={() => setBulk({ decision: "allow", asks: selected, scope: "selected" })}
          >
            Allow {selected.length}
          </Button>
        </section>
      )}

      <BulkConfirm
        answer={bulk}
        onCancel={() => setBulk(undefined)}
        onDone={answered}
        send={(answer) =>
          api.answerPermissions({
            decision: answer.decision,
            requests: answer.asks.map((ask) => ({
              sessionId: ask.event.sessionId,
              requestId: ask.event.payload.requestId,
            })),
          })
        }
      />
    </section>
  );
}

interface FilterSelectProps {
  label: string;
  value: string | undefined;
  options: [string | undefined, string][];
  onChange: (value: string | undefined) => void;
}

// The shared filter chip; "" stands for All.
function FilterSelect({ label, value, options, onChange }: FilterSelectProps) {
  const choices = [
    { value: "", label: "All" },
    ...options.map(([id, name]) => ({ value: id ?? "", label: name })),
  ];
  return (
    <ChoiceMenu
      label={label}
      value={value ?? ""}
      choices={choices}
      onChange={(chosen) => onChange(chosen === "" ? undefined : chosen)}
    />
  );
}
