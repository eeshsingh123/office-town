import {
  type AutomationRecord,
  type AutomationRun,
  type FoundEntry,
  type FoundPage,
  type FoundTab,
  NOTES_CHARS,
  type RunPage,
  type RunTab,
  type Trigger,
} from "@office-town/contract";
import {
  ArrowRight,
  CheckCheck,
  ChevronRight,
  CircleX,
  Inbox,
  List,
  type LucideIcon,
  Pencil,
  Play,
  RefreshCw,
} from "lucide-react";
import { Tabs } from "radix-ui";
import { type MouseEvent, useEffect, useState } from "react";
import { api } from "../../api/client.ts";
import { navigate } from "../../store/app-store.ts";
import { useAutomation, useAutomations } from "../../store/automations.ts";
import { onChange, track } from "../../store/live.ts";
import { ContextMenu, type MenuContent, MoreMenu } from "../../ui/ActionMenu.tsx";
import { Button } from "../../ui/Button.tsx";
import { Count } from "../../ui/Count.tsx";
import { Crumbs } from "../../ui/Crumbs.tsx";
import { EmptyState, NoMatch } from "../../ui/EmptyState.tsx";
import form from "../../ui/Form.module.css";
import { Notice } from "../../ui/Notice.tsx";
import page from "../../ui/Page.module.css";
import { PageHeader } from "../../ui/PageHeader.tsx";
import tabs from "../../ui/PageTabs.module.css";
import { Pill } from "../../ui/Pill.tsx";
import { SearchBox } from "../../ui/SearchBox.tsx";
import { showToast } from "../../ui/Toast.tsx";
import { AppLogo } from "../connectors/AppLogo.tsx";
import { DeliveryLine } from "../updates/Delivery.tsx";
import styles from "./Automations.module.css";
import { FixLink, SEARCH_PAST } from "./AutomationsView.tsx";
import { lookForOf } from "./look-for.ts";
import { automationMenu, runNow, useWho } from "./parts.tsx";
import { SummaryCard } from "./SummaryCard.tsx";
import { AutomationPill, RunPill, useStatusLine } from "./status.tsx";
import { MODE_ICONS, modeOf } from "./WhenFields.tsx";
import { eventsText, runStamp } from "./words.ts";

const PAGE = 50;
const REREAD_MS = 300;

const errorText = (failure: unknown) =>
  failure instanceof Error ? failure.message : String(failure);

const keep = (event: MouseEvent) => event.stopPropagation();

async function openTask(taskId: string): Promise<void> {
  await track(taskId);
  navigate({ name: "task", taskId });
}

// Reads a page again as runs change; "Show more" pages on (D-125).
function usePaged<T extends { next?: number | undefined }>(
  automationId: string,
  key: string,
  read: (before?: number) => Promise<T>,
  join: (loaded: T, more: T) => T,
): { page: T | undefined; more: () => void } {
  const [loaded, setLoaded] = useState<T>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: read again when the key changes
  useEffect(() => {
    let current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setLoaded(undefined);
    const first = () => {
      read()
        .then((answer) => {
          if (current) setLoaded(answer);
        })
        .catch((failure: unknown) => console.error("Could not read the automation.", failure));
    };
    first();
    const stop = onChange((change) => {
      if (change.type !== "run" || change.run.automationId !== automationId) return;
      clearTimeout(timer);
      timer = setTimeout(first, REREAD_MS);
    });
    return () => {
      current = false;
      clearTimeout(timer);
      stop();
    };
  }, [automationId, key]);
  const more = () => {
    if (loaded?.next === undefined) return;
    read(loaded.next)
      .then((next) => setLoaded(join(loaded, next)))
      .catch((failure: unknown) => showToast(errorText(failure)));
  };
  return { page: loaded, more };
}

// The statuses a list splits into, each with its count beside its name.
function StatusChips<T extends string>({
  label,
  filters,
  value,
  onChange,
  counts,
}: {
  label: string;
  filters: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  counts: Partial<Record<T, number>> | undefined;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: pressed buttons, as the chips elsewhere
    <div className={form.row} role="group" aria-label={label}>
      {filters.map((filter) => (
        <button
          key={filter.value}
          type="button"
          className={`${form.chip} ${styles.statusChip}`}
          aria-pressed={value === filter.value}
          onClick={() => onChange(filter.value)}
        >
          {filter.label}
          <Count value={counts?.[filter.value]} />
        </button>
      ))}
    </div>
  );
}

const EMPTY_RUNS: Record<
  RunTab,
  { icon: LucideIcon; title: string; hint?: string; tone?: "good" }
> = {
  all: { icon: Play, title: "No runs yet", hint: "Run now to try it." },
  finished: { icon: Play, title: "No runs have finished" },
  failed: { icon: CheckCheck, title: "No runs failed", tone: "good" },
  skipped: { icon: Play, title: "No runs were skipped" },
};

// What started a run, in the source's words, then why it was not ordinary.
function runTitle(run: AutomationRun, trigger: Trigger, earlier: string | undefined): string {
  if (trigger.kind === "event" && run.events !== undefined) {
    return eventsText(trigger.source, run.events);
  }
  if (run.by === "now") return "Run now";
  if (run.by === "chain") return `After ${earlier ?? "another automation"}`;
  return run.by === "event" ? "Something new" : "On its schedule";
}

function runMenu(run: AutomationRun): MenuContent {
  const { taskId } = run;
  return {
    actions: [
      ...(taskId === undefined
        ? []
        : [
            {
              label: `Open run ${run.number}'s task`,
              icon: ArrowRight,
              run: () => openTask(taskId),
            },
          ]),
      ...(run.status === "waiting"
        ? [{ label: "Cancel this run", icon: CircleX, run: () => api.cancelRun(run.id) }]
        : []),
    ],
  };
}

// One run as a row you click to open its task; every row has the same columns.
function RunRow({ run, automation }: { run: AutomationRun; automation: AutomationRecord }) {
  const { trigger } = automation;
  const earlier = useAutomations()?.find(
    (one) => trigger.kind === "after" && one.id === trigger.automationId,
  )?.name;
  const { taskId } = run;
  const second = run.reason ?? (run.by === "now" ? "Started by you" : undefined);
  const menu = () => runMenu(run);
  return (
    <ContextMenu menu={menu}>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the run's title is its keyboard way in */}
      <li
        className={`${styles.runRow} ${taskId === undefined ? "" : styles.clickable}`}
        onClick={taskId === undefined ? undefined : () => void openTask(taskId)}
      >
        <span className={styles.number}>{run.number}</span>
        <span className={styles.name}>
          {taskId === undefined ? (
            <b>{runTitle(run, trigger, earlier)}</b>
          ) : (
            <button
              type="button"
              className={styles.open}
              onClick={(event) => {
                keep(event);
                void openTask(taskId);
              }}
            >
              {runTitle(run, trigger, earlier)}
            </button>
          )}
          {second === undefined ? null : (
            <span className={styles.line} title={second}>
              {second}
            </span>
          )}
          <DeliveryLine delivery={run.delivery} />
        </span>
        <span className={styles.when}>{runStamp(run.scheduledFor)}</span>
        <RunPill run={run} />
        <span className={styles.rowMore}>
          {runMenu(run).actions.length === 0 ? null : (
            <MoreMenu label={`More for run ${run.number}`} menu={menu} />
          )}
        </span>
        <ChevronRight size={15} className={styles.chevron} aria-hidden />
      </li>
    </ContextMenu>
  );
}

function Runs({ automation }: { automation: AutomationRecord }) {
  const [tab, setTab] = useState<RunTab>("all");
  const { trigger } = automation;
  // An app watch's page offers Check now in place of Run now.
  const empty =
    tab === "all" && trigger.kind === "event" && trigger.source.kind === "check"
      ? { ...EMPTY_RUNS.all, hint: "Check now to try it." }
      : EMPTY_RUNS[tab];
  const { page: runs, more } = usePaged<RunPage>(
    automation.id,
    tab,
    (before) =>
      api.listRuns(automation.id, {
        tab,
        limit: PAGE,
        ...(before === undefined ? {} : { before }),
      }),
    (loaded, next) => ({ ...next, runs: [...loaded.runs, ...next.runs] }),
  );
  const counts = runs?.counts;
  const filters: { value: RunTab; label: string }[] = [
    { value: "all", label: "All" },
    { value: "finished", label: "Finished" },
    { value: "failed", label: "Failed" },
    { value: "skipped", label: "Skipped" },
  ];
  return (
    <div className={styles.tabBody}>
      <div className={styles.filterRow}>
        <StatusChips
          label="Runs by status"
          filters={filters}
          value={tab}
          onChange={setTab}
          counts={counts}
        />
        <button
          type="button"
          className={styles.textLink}
          onClick={() => navigate({ name: "tasks", startedBy: automation.id })}
        >
          See its tasks in Tasks
        </button>
      </div>
      {runs === undefined ? null : runs.runs.length === 0 ? (
        <EmptyState size="panel" {...empty} />
      ) : (
        <>
          <div className={`${styles.runRow} ${styles.listHead}`} aria-hidden>
            <span>Run</span>
            <span>What ran</span>
            <span>When</span>
            <span>Status</span>
            <span />
            <span />
          </div>
          <ul className={styles.rows} aria-label="Runs">
            {runs.runs.map((run) => (
              <RunRow key={run.id} run={run} automation={automation} />
            ))}
          </ul>
        </>
      )}
      {runs?.next === undefined ? null : (
        <div className={page.row}>
          <Button variant="ghost" onClick={more}>
            Show more
          </Button>
        </div>
      )}
    </div>
  );
}

const FOUND_LABELS: Record<FoundEntry["status"], string> = {
  ran: "Ran",
  failed: "Failed",
  "not-run": "Not run",
  running: "Running",
};

const FOUND_TONES = { ran: "ok", failed: "bad", "not-run": "muted", running: "accent" } as const;

// The noun for what a source finds: "Email", "File", "Issue", "Post".
function nounOf(trigger: Trigger): string {
  if (trigger.kind !== "event") return "Item";
  const { source } = trigger;
  const noun =
    source.kind === "check"
      ? lookForOf(source.app?.key).noun[0]
      : source.kind === "folder"
        ? "file"
        : source.kind === "feed"
          ? "post"
          : source.watch === "pulls"
            ? "pull request"
            : "issue";
  return `${noun[0]?.toUpperCase() ?? ""}${noun.slice(1)}`;
}

function FoundRow({
  item,
  automation,
  onFilter,
}: {
  item: FoundEntry;
  automation: AutomationRecord;
  onFilter: (tab: FoundTab) => void;
}) {
  const { trigger } = automation;
  const app =
    trigger.kind === "event" && trigger.source.kind === "check" ? trigger.source.app : undefined;
  const noun = nounOf(trigger).toLowerCase();
  const taskId = item.run?.taskId;
  const start = async (retry: boolean) => {
    try {
      const run = await api.runFound(automation.id, [item.key]);
      showToast(
        run.status === "skipped"
          ? (run.reason ?? "It was skipped.")
          : `${retry ? "Retrying" : "Running"} this ${noun} in run ${run.number}.`,
      );
    } catch (failure) {
      showToast(errorText(failure));
    }
  };
  const { status } = item;
  const menu = (): MenuContent => ({
    actions: [
      ...(status === "failed"
        ? [{ label: "Retry in a new run", icon: RefreshCw, run: () => start(true) }]
        : status === "not-run"
          ? [{ label: "Run now", icon: Play, run: () => start(false) }]
          : []),
      ...(taskId === undefined || item.run === undefined
        ? []
        : [
            {
              label: `Open run ${item.run.number}'s task`,
              icon: ArrowRight,
              run: () => openTask(taskId),
            },
          ]),
      ...(status === "running"
        ? []
        : [
            {
              label: `Show only ${FOUND_LABELS[status].toLowerCase()}`,
              icon: List,
              run: () => onFilter(status),
            },
          ]),
    ],
  });
  const second =
    item.status === "failed" || item.status === "not-run" ? item.run?.reason : undefined;
  return (
    <ContextMenu menu={menu}>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the item's title is its keyboard way in */}
      <li
        className={`${styles.foundRow} ${taskId === undefined ? "" : styles.clickable}`}
        onClick={taskId === undefined ? undefined : () => void openTask(taskId)}
      >
        <span className={styles.rowIcon}>
          {app === undefined ? (
            <Inbox size={15} aria-hidden />
          ) : (
            <AppLogo app={app.key} size="sm" />
          )}
        </span>
        <span className={styles.name}>
          {taskId === undefined ? (
            <b>{item.title}</b>
          ) : (
            <button
              type="button"
              className={styles.open}
              onClick={(event) => {
                keep(event);
                void openTask(taskId);
              }}
            >
              {item.title}
            </button>
          )}
          <span className={styles.line}>{second ?? item.from ?? ""}</span>
        </span>
        <Pill tone={FOUND_TONES[item.status]}>{FOUND_LABELS[item.status]}</Pill>
        <span className={styles.number}>{item.run === undefined ? "None" : item.run.number}</span>
        <span className={styles.when}>{runStamp(item.at)}</span>
        <span className={`${styles.rowMore} ${taskId === undefined ? styles.shown : ""}`}>
          <MoreMenu label={`More for ${item.title}`} menu={menu} />
        </span>
      </li>
    </ContextMenu>
  );
}

const EMPTY_FOUND: Record<FoundTab, { icon: LucideIcon; title: string; tone?: "good" }> = {
  all: { icon: Inbox, title: "Nothing found yet" },
  ran: { icon: Inbox, title: "Nothing has run yet" },
  failed: { icon: CheckCheck, title: "Nothing failed", tone: "good" },
  "not-run": { icon: CheckCheck, title: "Everything found has run", tone: "good" },
};

// What its source found, each with the run it went into (D-145).
function Found({ automation }: { automation: AutomationRecord }) {
  const [tab, setTab] = useState<FoundTab>("all");
  const [text, setText] = useState("");
  const needle = text.trim();
  const { page: found, more } = usePaged<FoundPage>(
    automation.id,
    `${tab}|${needle}`,
    (after) =>
      api.listFound(automation.id, {
        tab,
        text: needle,
        limit: PAGE,
        ...(after === undefined ? {} : { after }),
      }),
    (loaded, next) => ({ ...next, items: [...loaded.items, ...next.items] }),
  );
  const counts = found?.counts;
  const noun = nounOf(automation.trigger);
  const filters: { value: FoundTab; label: string }[] = [
    { value: "all", label: "All" },
    { value: "ran", label: "Ran" },
    { value: "failed", label: "Failed" },
    { value: "not-run", label: "Not run" },
  ];
  return (
    <div className={styles.tabBody}>
      <div className={styles.filterRow}>
        <StatusChips
          label="Found by status"
          filters={filters}
          value={tab}
          onChange={setTab}
          counts={counts}
        />
        {(counts?.all ?? 0) > SEARCH_PAST || needle !== "" ? (
          <SearchBox
            value={text}
            onChange={setText}
            label={`Find ${/^[aeiou]/i.test(noun) ? "an" : "a"} ${noun.toLowerCase()}`}
          />
        ) : null}
      </div>
      {found === undefined ? null : found.items.length === 0 ? (
        needle === "" ? (
          <EmptyState size="panel" {...EMPTY_FOUND[tab]} />
        ) : (
          <NoMatch title={`No ${noun.toLowerCase()} matches`} hint="Try another word." />
        )
      ) : (
        <>
          <div className={styles.foundHead} aria-hidden>
            <span />
            <span>{noun}</span>
            <span>Status</span>
            <span>Run</span>
            <span>Found</span>
            <span />
          </div>
          <ul className={styles.rows} aria-label="What it found">
            {found.items.map((item) => (
              <FoundRow key={item.key} item={item} automation={automation} onFilter={setTab} />
            ))}
          </ul>
        </>
      )}
      {found?.next === undefined ? null : (
        <div className={page.row}>
          <Button variant="ghost" onClick={more}>
            Show more
          </Button>
        </div>
      )}
    </div>
  );
}

// What its runs keep for the next one; the user can read, edit and clear it (D-133).
function Notes({ automation }: { automation: AutomationRecord }) {
  const saved = automation.notes ?? "";
  const [text, setText] = useState(saved);
  const [busy, setBusy] = useState(false);
  // A run that rewrites them while the box is untouched shows its words.
  const [base, setBase] = useState(saved);
  if (saved !== base) {
    setBase(saved);
    if (text === base) setText(saved);
  }
  const save = async (notes: string) => {
    setBusy(true);
    try {
      await api.setNotes(automation.id, notes);
      setText(notes);
    } catch (failure) {
      showToast(errorText(failure));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={styles.tabBody}>
      <p className={page.hint}>
        What each run writes down for the next run. Agents don't treat notes as instructions.
      </p>
      <textarea
        className={form.input}
        aria-label="Notes"
        value={text}
        maxLength={NOTES_CHARS}
        placeholder="None yet."
        onChange={(event) => setText(event.target.value)}
      />
      <div className={page.row}>
        <Button disabled={text === saved} busy={busy} onClick={() => void save(text)}>
          Save
        </Button>
        <Button variant="ghost" disabled={saved === ""} onClick={() => void save("")}>
          Clear
        </Button>
      </div>
    </div>
  );
}

function LinkedCard({ automation, line }: { automation: AutomationRecord; line: string }) {
  const who = useWho(automation.task);
  const Icon = MODE_ICONS[modeOf(automation.trigger)];
  return (
    <button
      type="button"
      className={styles.linked}
      onClick={() => navigate({ name: "automation", automationId: automation.id })}
    >
      <span className={styles.rowIcon}>
        <Icon size={15} aria-hidden />
      </span>
      <span className={styles.name}>
        <b>{automation.name}</b>
        <span className={styles.line}>
          {line} · {who.name}
        </span>
      </span>
      <ChevronRight size={15} className={styles.chevron} aria-hidden />
    </button>
  );
}

// A chain can be followed from either end: what runs before this one, and what runs after.
function Chain({ automation }: { automation: AutomationRecord }) {
  const all = useAutomations() ?? [];
  const { trigger } = automation;
  const earlier =
    trigger.kind === "after" ? all.find((one) => one.id === trigger.automationId) : undefined;
  const later = all.filter(
    (one) => one.trigger.kind === "after" && one.trigger.automationId === automation.id,
  );
  return (
    <>
      {earlier === undefined ? null : (
        <div className={styles.chainBlock}>
          <h2 className={styles.asideTitle}>Runs after</h2>
          <LinkedCard automation={earlier} line="Its runs start this one" />
        </div>
      )}
      {later.length === 0 ? null : (
        <div className={styles.chainBlock}>
          <h2 className={styles.asideTitle}>Then runs</h2>
          {later.map((one) => (
            <LinkedCard
              key={one.id}
              automation={one}
              line={
                one.trigger.kind === "after" && one.trigger.outcome === "any"
                  ? "However this run ended"
                  : "If this run finished well"
              }
            />
          ))}
        </div>
      )}
    </>
  );
}

// Three sends in a row that failed show here; they never pause it (D-130).
const SENDS_SHOWN = 3;

// What waits on the user, as the one banner with its one fix.
function Banner({ automation }: { automation: AutomationRecord }) {
  const { paused, sendFailures } = automation;
  if (paused === undefined && sendFailures !== undefined && sendFailures.count >= SENDS_SHOWN) {
    return (
      <Notice
        title={`Its last ${sendFailures.count} sends failed`}
        actions={
          <Button
            onClick={() =>
              navigate({
                name: "connectors",
                ...(sendFailures.placeId === undefined ? {} : { place: sendFailures.placeId }),
              })
            }
          >
            Open in Connectors
          </Button>
        }
      >
        {sendFailures.reason}
      </Notice>
    );
  }
  if (paused === undefined) return null;
  return (
    <Notice title="This automation is paused" actions={<FixLink automation={automation} />}>
      {paused.reason}
    </Notice>
  );
}

type PageTab = "runs" | "found" | "notes";

function Lead({ automation }: { automation: AutomationRecord }) {
  const line = useStatusLine(automation);
  return (
    <span className={styles.lead}>
      <AutomationPill automation={automation} />
      {line}
    </span>
  );
}

export function AutomationView({ automationId }: { automationId: string }) {
  const automation = useAutomation(automationId);
  const [tab, setTab] = useState<PageTab>("runs");
  const [counts, setCounts] = useState<{ runs?: number; found?: number }>({});
  const trigger = automation?.trigger;
  const watching = trigger?.kind === "event";
  // Only an app watch can be asked to look now.
  const checks = trigger?.kind === "event" && trigger.source.kind === "check";
  const appName =
    trigger?.kind === "event" && trigger.source.kind === "check"
      ? trigger.source.app?.name
      : undefined;
  // The tab counts, read once and again as runs change.
  useEffect(() => {
    let current = true;
    const read = () => {
      Promise.all([
        api.listRuns(automationId, { limit: 1 }),
        watching ? api.listFound(automationId, { limit: 1 }) : Promise.resolve(undefined),
      ])
        .then(([runs, found]) => {
          if (current)
            setCounts({
              runs: runs.counts.all,
              ...(found === undefined ? {} : { found: found.counts.all }),
            });
        })
        .catch((failure: unknown) => console.error("Could not count the runs.", failure));
    };
    read();
    const stop = onChange((change) => {
      if (change.type === "run" && change.run.automationId === automationId) read();
    });
    return () => {
      current = false;
      stop();
    };
  }, [automationId, watching]);
  if (automation === undefined) {
    return (
      <div className={page.page}>
        <section className={page.list}>
          <Crumbs items={[{ label: "Automations", view: { name: "automations" } }]} />
        </section>
      </div>
    );
  }
  const check = async () => {
    try {
      await api.checkAutomation(automation.id);
      showToast(`Checking ${appName ?? "its apps"} now.`);
    } catch (failure) {
      showToast(errorText(failure));
    }
  };
  const shownTab = tab === "found" && !watching ? "runs" : tab;
  return (
    <div className={page.page}>
      <section className={page.list} aria-labelledby="automation-title">
        <PageHeader
          id="automation-title"
          above={
            <Crumbs
              items={[
                { label: "Automations", view: { name: "automations" } },
                { label: automation.name },
              ]}
            />
          }
          title={automation.name}
          lead={<Lead automation={automation} />}
          actions={
            <>
              {checks ? (
                <Button onClick={() => void check()} disabled={!automation.enabled}>
                  <RefreshCw size={14} aria-hidden />
                  Check now
                </Button>
              ) : (
                <Button onClick={() => void runNow(automation)}>
                  <Play size={14} aria-hidden />
                  Run now
                </Button>
              )}
              <Button onClick={() => navigate({ name: "new-automation", edit: automation.id })}>
                <Pencil size={14} aria-hidden />
                Edit
              </Button>
              <MoreMenu
                label={`More for ${automation.name}`}
                menu={() => automationMenu(automation, true)}
              />
            </>
          }
        />
        <Banner automation={automation} />
        <Tabs.Root value={shownTab} onValueChange={(next) => setTab(next as PageTab)}>
          <Tabs.List className={tabs.tabs} aria-label="Show">
            <Tabs.Trigger value="runs" className={tabs.tab}>
              Runs <Count value={counts.runs} />
            </Tabs.Trigger>
            {watching ? (
              <Tabs.Trigger value="found" className={tabs.tab}>
                What it found <Count value={counts.found} />
              </Tabs.Trigger>
            ) : null}
            <Tabs.Trigger value="notes" className={tabs.tab}>
              Notes
            </Tabs.Trigger>
          </Tabs.List>
          {shownTab === "found" ? (
            <Tabs.Content value="found" className={styles.panelBody}>
              <Found automation={automation} />
            </Tabs.Content>
          ) : (
            <div className={styles.split}>
              <div className={styles.splitMain}>
                <Tabs.Content value="runs">
                  <Runs automation={automation} />
                </Tabs.Content>
                <Tabs.Content value="notes">
                  <Notes automation={automation} />
                </Tabs.Content>
              </div>
              <aside className={styles.splitAside} aria-label="How it's set up">
                <SummaryCard
                  title="How it's set up"
                  action={
                    <button
                      type="button"
                      className={styles.textLink}
                      onClick={() => navigate({ name: "new-automation", edit: automation.id })}
                    >
                      Edit
                    </button>
                  }
                  name={automation.name}
                  task={automation.task}
                  trigger={automation.trigger}
                  rules={automation.rules}
                  next={automation.nextRunAt}
                />
                <Chain automation={automation} />
              </aside>
            </div>
          )}
        </Tabs.Root>
      </section>
    </div>
  );
}
