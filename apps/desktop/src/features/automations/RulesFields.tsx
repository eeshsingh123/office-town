import { type AutomationRules, automationRulesSchema } from "@office-town/contract";
import { ChevronDown, Hourglass } from "lucide-react";
import { useState } from "react";
import { OptionRows } from "../../ui/Choice.tsx";
import form from "../../ui/Form.module.css";
import { Switch, SwitchRow } from "../../ui/Switch.tsx";
import { AppLogo } from "../connectors/AppLogo.tsx";
import { type AppHolder, permissionOf } from "../connectors/connectors.ts";
import { PlacePicker } from "../updates/PlacePicker.tsx";
import { Dropdown } from "./Dropdown.tsx";
import { useAppsOf } from "./parts.tsx";
import styles from "./Setup.module.css";

export const DEFAULT_RULES: AutomationRules = automationRulesSchema.parse({});

type Set = (change: Partial<AutomationRules>) => void;

export const hours = (count: number) => (count === 1 ? "1 hour" : `${count} hours`);

// Without the key when empty, as saved automations have it.
function withList(
  rules: AutomationRules,
  key: "appsWithoutAsking" | "sendTo",
  next: string[],
): AutomationRules {
  const rest = { ...rules };
  delete rest[key];
  return next.length === 0 ? rest : { ...rest, [key]: next };
}

export function DecisionFields({ value, set }: { value: AutomationRules; set: Set }) {
  return (
    <div className={styles.twoUp}>
      <OptionRows
        name="decisions"
        label="What it can do on its own"
        value={value.decisions}
        onChange={(decisions) => set({ decisions })}
        options={[
          {
            value: "ask",
            title: "Ask me",
            description: "Plans and questions wait for you in Needs you.",
          },
          {
            value: "auto",
            title: "Auto",
            description:
              "The run approves its own plans and answers its own questions. Each decision shows in its task. Permissions still apply.",
          },
        ]}
      />
    </div>
  );
}

// The apps that ask or are read only; one that never asks needs no choice here.
export function useAskableApps(holder: AppHolder | undefined) {
  return useAppsOf(holder).flatMap((app) => {
    const permission = permissionOf(app.routes);
    return permission === "dont_ask" ? [] : [{ ...app, permission }];
  });
}

// The apps whoever does it can use: one set to Ask me first gets a switch; Read only stays so
// (D-129). Hidden when it has none.
export function AppFields({
  value,
  onChange,
  holder,
}: {
  value: AutomationRules;
  onChange: (next: AutomationRules) => void;
  holder: AppHolder | undefined;
}) {
  const allowed = value.appsWithoutAsking ?? [];
  const apps = useAskableApps(holder);
  if (apps.length === 0) return null;
  return (
    <ul className={styles.appRows}>
      {apps.map((app) => (
        <li key={app.key} className={styles.appRow}>
          <AppLogo app={app.logo} size="sm" />
          <span className={styles.appText}>
            <b>{app.name}</b>
            <span>
              {app.permission === "read_only"
                ? "Set to Read only in Connectors"
                : "Set to Ask me first in Connectors"}
            </span>
          </span>
          {app.permission === "read_only" ? (
            <span className={form.hint}>Read only</span>
          ) : (
            <Switch
              label={`${app.name} without asking`}
              on={allowed.includes(app.key)}
              onChange={(on) =>
                onChange(
                  withList(
                    value,
                    "appsWithoutAsking",
                    on ? [...allowed, app.key] : allowed.filter((key) => key !== app.key),
                  ),
                )
              }
            />
          )}
        </li>
      ))}
    </ul>
  );
}

// Where results go: places connected once in Connectors (D-130), the Library and review.
export function ResultFields({
  value,
  onChange,
  library,
  workspace,
}: {
  value: AutomationRules;
  onChange: (next: AutomationRules) => void;
  // A chief's goal has no workspace, so no Library to save to.
  library: boolean;
  workspace: string | undefined;
}) {
  return (
    <>
      <div className={form.field}>
        <span className={form.label}>Send results to</span>
        <PlacePicker
          label="Send results to"
          picked={value.sendTo ?? []}
          onChange={(next) => onChange(withList(value, "sendTo", next))}
          empty="Nowhere"
          triggerClassName={styles.select}
        />
        <p className={form.hint}>A short note goes there too when a run fails or waits for you.</p>
      </div>
      {library ? (
        <SwitchRow
          label="Save each result to the Library"
          hint={`Anyone using the ${workspace ?? "same"} workspace can open it.`}
          on={value.saveResult}
          onChange={(saveResult) => onChange({ ...value, saveResult })}
        />
      ) : null}
      <SwitchRow
        label="Let me review each run"
        hint="When off, finished runs are marked Done."
        on={value.review}
        onChange={(review) => onChange({ ...value, review })}
      />
    </>
  );
}

// "No limit" stands for null, which a choice cannot hold.
const NO_LIMIT = "0";

const timingText = (value: AutomationRules) =>
  [
    `Waits up to ${hours(value.waitHours)} for a busy team`,
    value.catchUpHours === 0
      ? "Skips a run missed while Office Town is closed"
      : `Runs a missed run if Office Town opens within ${hours(value.catchUpHours)}`,
    value.answerWithinHours === null
      ? "Waits for your answer as long as it takes"
      : `Ends a run after ${hours(value.answerWithinHours)} without your answer`,
  ].join(" · ");

// The four timing rules as one row whose line says what they are set to; opened, each is one
// sentence with one choice.
export function TimingFields({
  value,
  onChange,
  usage,
}: {
  value: AutomationRules;
  onChange: (next: AutomationRules) => void;
  // The provider whose usage limits Office Town can read, for the last rule.
  usage: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const set: Set = (change) => onChange({ ...value, ...change });
  return (
    <div className={styles.timing}>
      <button
        type="button"
        className={styles.timingHead}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className={styles.modeIcon}>
          <Hourglass size={15} aria-hidden />
        </span>
        <span className={styles.modeText}>
          <b>If something gets in the way</b>
          {open ? null : <span>{timingText(value)}</span>}
        </span>
        <ChevronDown size={16} className={styles.chevron} aria-hidden />
      </button>
      {open ? (
        <div className={styles.timingRules}>
          <p className={styles.sentenceLine}>
            If the team is busy, wait up to
            <Dropdown
              inline
              label="Longest wait"
              value={String(value.waitHours)}
              options={[1, 2, 4, 6, 12].map((count) => ({
                value: String(count),
                label: hours(count),
              }))}
              onChange={(picked) => set({ waitHours: Number(picked) })}
            />
            then skip the run.
          </p>
          <p className={styles.sentenceLine}>
            If Office Town was closed at its time,
            <Dropdown
              inline
              label="Catch up"
              value={String(value.catchUpHours)}
              options={[
                { value: "0", label: "skip the run" },
                ...[1, 2, 6, 12, 24, 48].map((count) => ({
                  value: String(count),
                  label: `run it if it opens within ${hours(count)}`,
                })),
              ]}
              onChange={(picked) => set({ catchUpHours: Number(picked) })}
            />
          </p>
          <p className={styles.sentenceLine}>
            If a run waits for your answer,
            <Dropdown
              inline
              label="Answer within"
              value={value.answerWithinHours === null ? NO_LIMIT : String(value.answerWithinHours)}
              options={[
                ...[1, 4, 12, 24, 48, 72, 168].map((count) => ({
                  value: String(count),
                  label: `end it after ${count === 168 ? "7 days" : hours(count)}`,
                })),
                { value: NO_LIMIT, label: "wait as long as it takes" },
              ]}
              onChange={(picked) =>
                set({ answerWithinHours: picked === NO_LIMIT ? null : Number(picked) })
              }
            />
          </p>
          {usage === undefined ? null : (
            <p className={styles.sentenceLine}>
              When {usage}'s usage is high,
              <Dropdown
                inline
                label="High usage"
                value={value.skipAbove === undefined ? "never" : String(value.skipAbove)}
                options={[
                  { value: "never", label: "wait until there's room" },
                  { value: "0.9", label: "skip a run past 90%" },
                  { value: "0.7", label: "skip a run past 70%" },
                ]}
                onChange={(picked) => {
                  const { skipAbove: _, ...rest } = value;
                  onChange(
                    picked === "never"
                      ? rest
                      : { ...rest, skipAbove: picked === "0.7" ? 0.7 : 0.9 },
                  );
                }}
              />
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
