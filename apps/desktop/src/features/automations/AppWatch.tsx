import type { CheckTrial, RoleSettings } from "@office-town/contract";
import { Plus, RefreshCw } from "lucide-react";
import { nameOf } from "../../store/agent-names.ts";
import { navigate, useApp } from "../../store/app-store.ts";
import { Button } from "../../ui/Button.tsx";
import form from "../../ui/Form.module.css";
import { Notice } from "../../ui/Notice.tsx";
import { Parts } from "../../ui/Parts.tsx";
import { Segments } from "../../ui/Segments.tsx";
import { AppLogo } from "../connectors/AppLogo.tsx";
import type { AppHolder } from "../connectors/connectors.ts";
import { useModelName } from "../profiles/model-line.ts";
import { countText, lookForOf } from "./look-for.ts";
import { useAppsOf } from "./parts.tsx";
import styles from "./Setup.module.css";
import { settingsOf, type TaskForm } from "./task-form.ts";
import type { WhenForm } from "./when-form.ts";
import { runTime } from "./words.ts";

type Set = (change: Partial<WhenForm>) => void;

const GAPS: { value: string; label: string }[] = [
  { value: "15", label: "15 minutes" },
  { value: "30", label: "30 minutes" },
  { value: "60", label: "Hour" },
  { value: "240", label: "4 hours" },
  { value: "1440", label: "Day" },
];

export interface TrialState {
  // What it was run for, so a change to the app or the words hides a stale answer.
  key: string;
  busy: boolean;
  result?: CheckTrial;
  error?: string;
}

// Who does the check: whoever does the task, on its model (D-144). Named mid-sentence.
function useChecker(value: TaskForm): { name: string; settings: RoleSettings | undefined } {
  const harnesses = useApp((state) => state.harnesses);
  const departments = useApp((state) => state.departments);
  const agents = useApp((state) => state.agents);
  const chiefId = useApp((state) => state.chiefId);
  if (value.who === "chief") {
    const chief = chiefId === undefined ? undefined : agents[chiefId];
    return { name: nameOf(chief) ?? "the chief", settings: chief?.settings };
  }
  if (value.who === "department") {
    const department =
      value.departmentId === undefined ? undefined : departments[value.departmentId];
    const lead = department === undefined ? undefined : agents[department.leadAgentId];
    return { name: nameOf(lead) ?? "its lead", settings: lead?.settings };
  }
  return { name: "the assistant", settings: settingsOf(value, harnesses) };
}

function Found({
  trial,
  appKey,
  appName,
  onRun,
  canRun,
  running,
}: {
  trial: CheckTrial;
  appKey: string | undefined;
  appName: string;
  onRun: () => void;
  // Run on these now saves it first, so the form must be complete.
  canRun: boolean;
  running: boolean;
}) {
  const checked = (
    <Parts
      parts={[`Checked ${runTime(trial.at).toLowerCase()}`, `Took ${trial.seconds} s`]}
      className={form.hint}
    />
  );
  if (trial.items.length === 0) {
    return (
      <div className={styles.found}>
        <div className={styles.foundHead}>
          <span>Nothing matches yet</span>
          {checked}
        </div>
      </div>
    );
  }
  const [, many] = lookForOf(appKey).noun;
  return (
    <div className={styles.found}>
      <div className={styles.foundHead}>
        <span className={styles.foundTitle}>
          {appKey === undefined ? null : <AppLogo app={appKey} size="sm" />}
          Found {countText(appKey, trial.items.length)}
        </span>
        {checked}
      </div>
      <ul className={styles.foundList}>
        {trial.items.map((item) => (
          <li key={item.key} className={styles.foundItem}>
            <span className={styles.foundText}>
              <b>{item.title}</b>
              {item.from === undefined ? null : <span>{item.from}</span>}
            </span>
            <span className={form.hint}>{runTime(item.at)}</span>
          </li>
        ))}
      </ul>
      <div className={styles.foundFoot}>
        <span>
          These are already in {appName}, so they won't start a run. Only {many} that arrive after
          you save will.
        </span>
        <Button
          onClick={onRun}
          disabled={!canRun && !running}
          busy={running}
          title={
            canRun
              ? undefined
              : "Fill in the rest of the automation first. This button saves it, then runs it on these."
          }
        >
          Run on these now
        </Button>
      </div>
    </div>
  );
}

// When an app has something new (D-144): the app, what to look for, how often, and a real check
// before saving.
export function AppWatch({
  value,
  set,
  holder,
  task,
  trial,
  onTry,
  onRunSeen,
  canRun,
  running,
}: {
  value: WhenForm;
  set: Set;
  holder: AppHolder | undefined;
  task: TaskForm;
  trial: TrialState | undefined;
  onTry: (() => void) | undefined;
  onRunSeen: () => void;
  canRun: boolean;
  running: boolean;
}) {
  // GitHub has a card of its own.
  const apps = useAppsOf(holder).filter(({ key }) => key !== "github");
  const checker = useChecker(task);
  const model = useModelName(checker.settings, checker.settings?.model);
  const picked = value.app;
  // Picked earlier, or by a description, but not one whoever checks can use now.
  const missingApp =
    picked !== undefined && !apps.some((app) => app.key === picked.key) ? picked : undefined;
  const lookFor = lookForOf(picked?.key);
  const perDay = Math.round((24 * 60) / value.everyMinutes);
  return (
    <div className={styles.panel}>
      <div className={styles.panelHead}>
        <span className={form.label}>App</span>
        <span className={form.hint}>The apps {checker.name} can use</span>
      </div>
      <div className={styles.apps}>
        {apps.map((app) => (
          <button
            key={app.key}
            type="button"
            className={styles.appChip}
            aria-pressed={picked?.key === app.key}
            onClick={() => set({ app: { key: app.key, name: app.name } })}
          >
            <AppLogo app={app.logo} size="sm" />
            {app.name}
          </button>
        ))}
        {missingApp === undefined ? null : (
          <button type="button" className={styles.appChip} aria-pressed>
            <AppLogo app={missingApp.key} size="sm" />
            {missingApp.name}
          </button>
        )}
        <button
          type="button"
          className={`${styles.appChip} ${styles.addChip}`}
          onClick={() => navigate({ name: "connectors" })}
        >
          <Plus size={14} aria-hidden />
          Connect an app
        </button>
      </div>
      {missingApp === undefined ? null : (
        <Notice
          title={`${missingApp.name} is not set up for ${checker.name}`}
          actions={
            <Button onClick={() => navigate({ name: "connectors" })}>Open Connectors</Button>
          }
        >
          Checks fail until you connect it.
        </Notice>
      )}
      <label className={form.field}>
        <span className={form.label}>Look for</span>
        <textarea
          className={`${form.input} ${form.line}`}
          maxLength={2000}
          placeholder="For example: new emails with an invoice attached"
          value={value.look}
          onChange={(event) => set({ look: event.target.value })}
        />
      </label>
      <div className={form.row}>
        {lookFor.suggestions.map((suggestion) => (
          <button
            key={suggestion.label}
            type="button"
            className={form.chip}
            onClick={() => set({ look: suggestion.text })}
          >
            {suggestion.label}
          </button>
        ))}
      </div>
      <div className={form.field}>
        <span className={form.label}>Check every</span>
        <Segments
          label="Check every"
          value={String(value.everyMinutes)}
          options={GAPS}
          onChange={(minutes) => set({ everyMinutes: Number(minutes) })}
        />
        <p className={form.hint}>
          Each check is a short reply from {checker.name} on {model}, about{" "}
          {perDay === 1 ? "once" : `${perDay} times`} a day. It uses that plan's usage.
        </p>
      </div>
      <div className={styles.panelHead}>
        <span className={form.label}>Try it</span>
        <Button onClick={onTry} disabled={onTry === undefined} busy={trial?.busy === true}>
          <RefreshCw size={14} aria-hidden />
          Check now
        </Button>
      </div>
      {trial?.error === undefined ? null : (
        <p className={styles.problem} role="alert">
          {trial.error}
        </p>
      )}
      {trial?.result === undefined ? null : (
        <Found
          trial={trial.result}
          appKey={picked?.key}
          appName={picked?.name ?? "the app"}
          onRun={onRunSeen}
          canRun={canRun}
          running={running}
        />
      )}
    </div>
  );
}
