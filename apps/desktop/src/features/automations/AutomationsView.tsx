import type { AutomationRecord, AutomationSuggestion } from "@office-town/contract";
import { CalendarClock, CheckCheck, type LucideIcon, Plus } from "lucide-react";
import { type CSSProperties, type MouseEvent, useState } from "react";
import { api } from "../../api/client.ts";
import { nameOf } from "../../store/agent-names.ts";
import { navigate, useApp } from "../../store/app-store.ts";
import { useAutomationSuggestions, useAutomations } from "../../store/automations.ts";
import { ContextMenu, MoreMenu } from "../../ui/ActionMenu.tsx";
import { Avatar } from "../../ui/Avatar.tsx";
import { Button } from "../../ui/Button.tsx";
import { EmptyState, NoMatch } from "../../ui/EmptyState.tsx";
import { FilterBar } from "../../ui/FilterBar.tsx";
import page from "../../ui/Page.module.css";
import { PageHeader } from "../../ui/PageHeader.tsx";
import { SearchBox } from "../../ui/SearchBox.tsx";
import { Switch } from "../../ui/Switch.tsx";
import { TabRow } from "../../ui/TabRow.tsx";
import { showToast } from "../../ui/Toast.tsx";
import { AppLogo } from "../connectors/AppLogo.tsx";
import styles from "./Automations.module.css";
import { automationMenu, turn, useWhenText, useWho } from "./parts.tsx";
import { AutomationPill, causeOf, runsOf } from "./status.tsx";
import { MODE_ICONS, modeOf } from "./WhenFields.tsx";
import { stateOf } from "./words.ts";

type Tab = "all" | "needs" | "paused" | "off";

// Search and filters only once the list is long.
export const SEARCH_PAST = 8;

// An empty tab with no search is not a failed search: say plainly what is not there.
const EMPTY_TAB: Record<Tab, { icon: LucideIcon; title: string; tone?: "good" }> = {
  all: { icon: CalendarClock, title: "No automations yet" },
  needs: { icon: CheckCheck, title: "No automations are waiting for you", tone: "good" },
  paused: { icon: CalendarClock, title: "Nothing is paused" },
  off: { icon: CalendarClock, title: "Nothing is turned off" },
};

// Clicks on a row's own controls stay on them.
const keep = (event: MouseEvent) => event.stopPropagation();

// A click on a switch or button inside a row is that control's, not the row's.
const fromControl = (event: MouseEvent) =>
  event.target instanceof Element && event.target.closest("button, a, input") !== null;

export function FixLink({ automation }: { automation: AutomationRecord }) {
  const fix = automation.paused?.fix;
  if (fix === undefined) return null;
  const [label, act] =
    fix === "turn-on"
      ? ["Turn on again", () => void turn(automation, true)]
      : fix === "sign-in"
        ? ["Sign in", () => navigate({ name: "providers" })]
        : fix === "model"
          ? ["Pick a model", () => navigate({ name: "needs-you" })]
          : ["Edit", () => navigate({ name: "new-automation", edit: automation.id })];
  return (
    <button
      type="button"
      className={styles.fix}
      onClick={(event) => {
        keep(event);
        act();
      }}
    >
      {label}
    </button>
  );
}

// An automation that runs after another one, listed under it.
type Branch = { automation: AutomationRecord; next: Branch[] };

// Chains as a tree, in list order; one whose first is not shown stands on its own.
function chainsOf(shown: AutomationRecord[]): Branch[] {
  const ids = new Set(shown.map((one) => one.id));
  const firstOf = (one: AutomationRecord) =>
    one.trigger.kind === "after" && ids.has(one.trigger.automationId)
      ? one.trigger.automationId
      : undefined;
  const placed = new Set<string>();
  const grow = (automation: AutomationRecord): Branch => {
    placed.add(automation.id);
    const next = shown.filter((one) => firstOf(one) === automation.id && !placed.has(one.id));
    return { automation, next: next.map(grow) };
  };
  const tops = shown.filter((one) => firstOf(one) === undefined).map(grow);
  // A loop has no top; it still shows, from its first automation in the list.
  for (const one of shown) if (!placed.has(one.id)) tops.push(grow(one));
  return tops;
}

// "After File invoice emails finishes", the name of the one it follows opening it.
function WhenLine({ automation }: { automation: AutomationRecord }) {
  const all = useAutomations();
  const when = useWhenText(automation);
  const { trigger } = automation;
  const first =
    trigger.kind === "after" ? all?.find((one) => one.id === trigger.automationId) : undefined;
  if (trigger.kind !== "after" || first === undefined) return <>{when}</>;
  return (
    <>
      After{" "}
      <button
        type="button"
        className={styles.follows}
        onClick={(event) => {
          keep(event);
          navigate({ name: "automation", automationId: first.id });
        }}
      >
        {first.name}
      </button>{" "}
      {trigger.outcome === "done" ? "finishes" : "ends"}
    </>
  );
}

function Node({ branch, depth }: { branch: Branch; depth: number }) {
  const { automation, next } = branch;
  const who = useWho(automation.task);
  const cause = causeOf(automation);
  const runs = runsOf(automation);
  const { trigger } = automation;
  const Icon = MODE_ICONS[modeOf(trigger)];
  const app =
    trigger.kind === "event" && trigger.source.kind === "check" ? trigger.source.app : undefined;
  const state = stateOf(automation);
  const menu = () => automationMenu(automation, false);
  const open = () => navigate({ name: "automation", automationId: automation.id });
  return (
    <li className={styles.node} style={{ "--depth": depth } as CSSProperties}>
      <ContextMenu menu={menu}>
        {/* biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: the name is the row's keyboard way in */}
        <div
          className={styles.row}
          data-off={!automation.enabled || undefined}
          onClick={(event) => {
            if (!fromControl(event)) open();
          }}
        >
          <span className={styles.rowIcon}>
            <Icon size={16} aria-hidden />
          </span>
          <span className={styles.name}>
            <button
              type="button"
              className={styles.open}
              onClick={(event) => {
                keep(event);
                open();
              }}
            >
              {automation.name}
            </button>
            <span className={styles.line}>
              {app === undefined ? null : <AppLogo app={app.key} size="xs" />}
              <span className={styles.whenText}>
                <WhenLine automation={automation} />, run by {who.name}
              </span>
            </span>
          </span>
          <span className={styles.statusCell}>
            <AutomationPill automation={automation} />
            {cause === undefined ? null : (
              <span
                className={`${styles.line} ${state === "needs" || state === "paused" ? styles.urgent : ""}`}
              >
                {cause}
                {automation.paused === undefined ? null : (
                  <>
                    {". "}
                    <FixLink automation={automation} />
                  </>
                )}
              </span>
            )}
          </span>
          <span className={styles.runsCell}>
            <span className={styles.runsLabel}>{runs.label}</span>
            <span className={styles.runsValue}>{runs.value}</span>
            {runs.note === undefined ? null : <span className={styles.runsLabel}>{runs.note}</span>}
          </span>
          <Switch
            label={`${automation.name} on`}
            on={automation.enabled}
            onChange={(on) => void turn(automation, on)}
          />
          <span className={styles.rowMore}>
            <MoreMenu label={`More for ${automation.name}`} menu={menu} />
          </span>
        </div>
      </ContextMenu>
      {next.length === 0 ? null : (
        <ul className={styles.chain} aria-label={`Runs after ${automation.name}`}>
          {next.map((one) => (
            <Node key={one.automation.id} branch={one} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}

function SuggestionCard({
  suggestion,
  onDismissed,
}: {
  suggestion: AutomationSuggestion;
  onDismissed: () => void;
}) {
  const agent = useApp((state) => state.agents[suggestion.agentId]);
  const departments = useApp((state) => state.departments);
  const { automation } = suggestion;
  const who = useWho(automation.task);
  const when = useWhenText(automation);
  const [dismissing, setDismissing] = useState(false);
  const team =
    agent?.departmentId === undefined ? undefined : departments[agent.departmentId]?.name;
  const dismiss = async () => {
    setDismissing(true);
    try {
      await api.dismissAutomationSuggestion(suggestion.id);
      onDismissed();
    } catch (failure) {
      showToast(failure instanceof Error ? failure.message : String(failure));
      setDismissing(false);
    }
  };
  return (
    <article className={styles.suggestion} aria-label={automation.name}>
      <div className={styles.suggestionWho}>
        <Avatar
          name={nameOf(agent) ?? "Agent"}
          colour={agent?.colour ?? "var(--text-3)"}
          size={26}
        />
        <span className={styles.name}>
          <b>{nameOf(agent) ?? "An agent"}</b>
          <span className={styles.line}>{agent?.role ?? team ?? "Agent"}</span>
        </span>
      </div>
      <h3 className={styles.suggestionTitle}>{automation.name}</h3>
      <p className={styles.line}>
        {when}, run by {who.name}
      </p>
      <blockquote className={styles.reason}>{suggestion.why}</blockquote>
      <div className={page.row}>
        <Button onClick={() => navigate({ name: "new-automation", suggestion: suggestion.id })}>
          Set it up
        </Button>
        <Button variant="ghost" onClick={() => void dismiss()} busy={dismissing}>
          Dismiss
        </Button>
      </div>
    </article>
  );
}

// Schedules agents proposed, with their reason; nothing starts until the user sets one up
// (D-146). Hidden when there are none.
function Suggestions() {
  const suggestions = useAutomationSuggestions();
  const [dismissed, setDismissed] = useState<string[]>([]);
  const shown = (suggestions ?? []).filter((one) => !dismissed.includes(one.id));
  if (shown.length === 0) return null;
  return (
    <section className={page.section} aria-labelledby="suggestions-title">
      <div className={page.sectionHead}>
        <h2 id="suggestions-title" className={page.sectionTitle}>
          Suggested by your agents
        </h2>
        <span className={page.hint}>Nothing starts until you set it up.</span>
      </div>
      <div className={styles.suggestions}>
        {shown.map((suggestion) => (
          <SuggestionCard
            key={suggestion.id}
            suggestion={suggestion}
            onDismissed={() => setDismissed([...dismissed, suggestion.id])}
          />
        ))}
      </div>
    </section>
  );
}

const inTab = (automation: AutomationRecord, tab: Tab) => {
  const state = stateOf(automation);
  if (tab === "needs") return state === "needs" || state === "paused";
  if (tab === "paused") return state === "paused";
  if (tab === "off") return !automation.enabled;
  return true;
};

export function AutomationsView() {
  const automations = useAutomations();
  const departments = useApp((state) => state.departments);
  const [tab, setTab] = useState<Tab>("all");
  const [text, setText] = useState("");
  const all = automations ?? [];
  const searching = all.length > SEARCH_PAST;
  const needle = text.trim().toLowerCase();
  const shown = all.filter((automation) => {
    if (!inTab(automation, tab)) return false;
    if (needle === "") return true;
    const team =
      automation.task.kind === "department"
        ? (departments[automation.task.request.team.departmentId]?.name ?? "")
        : automation.task.kind;
    return `${automation.name} ${team}`.toLowerCase().includes(needle);
  });
  const count = (one: Tab) =>
    automations === undefined ? undefined : all.filter((each) => inTab(each, one)).length;

  return (
    <div className={page.page}>
      <section className={page.list} aria-labelledby="automations-title">
        <PageHeader
          id="automations-title"
          title="Automations"
          actions={
            <Button variant="primary" onClick={() => navigate({ name: "new-automation" })}>
              <Plus size={15} aria-hidden />
              New automation
            </Button>
          }
        />
        <Suggestions />
        {automations !== undefined && all.length === 0 ? (
          <EmptyState
            icon={CalendarClock}
            title="No automations yet"
            hint="Automations you create show up here."
          />
        ) : null}
        {all.length === 0 ? null : (
          <FilterBar
            tabs={
              <TabRow
                label="Automations by status"
                value={tab}
                onChange={setTab}
                tabs={[
                  { value: "all", label: "All", count: count("all") },
                  {
                    value: "needs",
                    label: "Needs you",
                    count: count("needs"),
                    urgent: (count("needs") ?? 0) > 0,
                  },
                  { value: "paused", label: "Paused", count: count("paused") },
                  { value: "off", label: "Off", count: count("off") },
                ]}
              />
            }
          >
            {searching ? (
              <SearchBox value={text} onChange={setText} label="Find an automation" />
            ) : undefined}
          </FilterBar>
        )}
        {all.length === 0 ? null : shown.length === 0 ? (
          needle === "" ? (
            <EmptyState {...EMPTY_TAB[tab]} />
          ) : (
            <NoMatch title="No automation matches" hint="Try another word." />
          )
        ) : (
          <ul className={styles.rows} aria-label="Automations">
            {chainsOf(shown).map((branch) => (
              <Node key={branch.automation.id} branch={branch} depth={0} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
