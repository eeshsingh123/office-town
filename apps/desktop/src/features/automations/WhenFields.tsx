import type {
  AutomationPreview,
  AutomationRecord,
  Schedule,
  ScheduleEnd,
  Trigger,
} from "@office-town/contract";
import {
  ArrowDown,
  Bell,
  Clock,
  Folder,
  GitPullRequest,
  type LucideIcon,
  Rss,
  Workflow,
} from "lucide-react";
import { useState } from "react";
import { navigate } from "../../store/app-store.ts";
import { useAutomations } from "../../store/automations.ts";
import { Button } from "../../ui/Button.tsx";
import { OptionRows } from "../../ui/Choice.tsx";
import { FolderField } from "../../ui/FolderField.tsx";
import form from "../../ui/Form.module.css";
import { dateText } from "../../ui/format.ts";
import { Segments } from "../../ui/Segments.tsx";
import { SwitchRow } from "../../ui/Switch.tsx";
import { useConnectors } from "../connectors/connectors.ts";
import { Dropdown } from "./Dropdown.tsx";
import { DateField, TimeField } from "./Pickers.tsx";
import { useWhenText, useWho } from "./parts.tsx";
import styles from "./Setup.module.css";
import { today, type WhenForm, type WhenMode } from "./when-form.ts";
import { DAY_NAMES, dayText, ordinal, runDay } from "./words.ts";

type Set = (change: Partial<WhenForm>) => void;

export const MODE_ICONS: Record<WhenMode, LucideIcon> = {
  schedule: Clock,
  check: Bell,
  folder: Folder,
  github: GitPullRequest,
  feed: Rss,
  after: Workflow,
};

export const modeOf = (trigger: Trigger): WhenMode =>
  trigger.kind === "schedule"
    ? "schedule"
    : trigger.kind === "after"
      ? "after"
      : trigger.source.kind;

const MODES: { value: WhenMode; title: string; description: string }[] = [
  {
    value: "schedule",
    title: "On a schedule",
    description: "Daily, weekly, monthly or every few hours",
  },
  {
    value: "check",
    title: "When an app has something new",
    description: "An email, a message, an issue",
  },
  { value: "folder", title: "When a file is added", description: "To a folder on this computer" },
  { value: "github", title: "On GitHub", description: "New issues or pull requests" },
  { value: "feed", title: "When a feed has new posts", description: "Any RSS or Atom address" },
  { value: "after", title: "After another automation", description: "When its run ends" },
];

export const useGitHubApp = () =>
  useConnectors().find((connector) => connector.setup.slug === "github");

// Six cards in place of tabs; picking one shows only its fields.
export function ModeCards({
  value,
  onChange,
}: {
  value: WhenMode;
  onChange: (mode: WhenMode) => void;
}) {
  return (
    <fieldset className={styles.modes}>
      <legend className="visually-hidden">When it runs</legend>
      {MODES.map((mode) => {
        const Icon = MODE_ICONS[mode.value];
        return (
          <label
            key={mode.value}
            className={styles.mode}
            data-selected={value === mode.value || undefined}
          >
            <input
              type="radio"
              name="when-mode"
              className="visually-hidden"
              checked={value === mode.value}
              onChange={() => onChange(mode.value)}
            />
            <span className={styles.modeIcon}>
              <Icon size={16} aria-hidden />
            </span>
            <span className={styles.modeText}>
              <b>{mode.title}</b>
              <span>{mode.description}</span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

type Repeat = Schedule["repeat"] | `hours:${number}`;

const REPEATS: { value: Repeat; label: string }[] = [
  { value: "daily", label: "day" },
  { value: "weekdays", label: "weekday" },
  { value: "weekly", label: "week" },
  { value: "monthly", label: "month" },
  ...[1, 2, 3, 4, 6, 8, 12].map((hours) => ({
    value: `hours:${hours}` as const,
    label: hours === 1 ? "hour" : `${hours} hours`,
  })),
  { value: "once", label: "once" },
];

const WEEK = [1, 2, 3, 4, 5, 6, 0];

const ENDS: { value: ScheduleEnd["kind"]; label: string }[] = [
  { value: "never", label: "Never ends" },
  { value: "on", label: "Ends on a date" },
  { value: "after", label: "Ends after a number of runs" },
];

function StartEnd({ value, set }: { value: WhenForm; set: Set }) {
  const { ends } = value;
  return (
    <div className={styles.sentenceLine}>
      <Dropdown
        inline
        label="Starts"
        value={value.starts === undefined ? "now" : "on"}
        options={[
          { value: "now", label: "Starts today" },
          { value: "on", label: "Starts on a date" },
        ]}
        onChange={(picked) => set({ starts: picked === "now" ? undefined : today() })}
      />
      {value.starts === undefined ? null : (
        <DateField label="Start date" value={value.starts} onChange={(starts) => set({ starts })} />
      )}
      <Dropdown
        inline
        label="Ends"
        value={ends.kind}
        options={ENDS}
        onChange={(kind) =>
          set({
            ends:
              kind === "on"
                ? { kind: "on", date: value.starts ?? today() }
                : kind === "after"
                  ? { kind: "after", runs: 10 }
                  : { kind: "never" },
          })
        }
      />
      {ends.kind === "on" ? (
        <DateField
          label="End date"
          value={ends.date}
          from={value.starts ?? today()}
          onChange={(date) => set({ ends: { kind: "on", date } })}
        />
      ) : ends.kind === "after" ? (
        <label className={styles.count}>
          <input
            type="number"
            aria-label="Runs"
            min={1}
            max={1000}
            value={ends.runs}
            onChange={(event) =>
              set({
                ends: {
                  kind: "after",
                  runs: Math.min(1000, Math.max(1, Number(event.target.value) || 1)),
                },
              })
            }
          />
          runs
        </label>
      ) : null}
    </div>
  );
}

const endText = (when: WhenForm) =>
  [
    when.starts === undefined ? "Starts today" : `Starts ${dayText(when.starts)}`,
    when.ends.kind === "never"
      ? "Never ends"
      : when.ends.kind === "on"
        ? `Ends ${dayText(when.ends.date)}`
        : `Ends after ${when.ends.runs} ${when.ends.runs === 1 ? "run" : "runs"}`,
    `Times in ${when.timeZone}`,
  ].join(". ");

const timeOf = (iso: string) => dateText(new Date(iso), "time");

// The coming week's runs by day; a time they all share is said once.
function NextRuns({ runs }: { runs: string[] }) {
  const days: { day: string; times: string[] }[] = [];
  for (const at of runs) {
    const day = runDay(at);
    const last = days.at(-1);
    if (last?.day === day) last.times.push(timeOf(at));
    else days.push({ day, times: [timeOf(at)] });
  }
  const shared = new Set(runs.map(timeOf)).size === 1 ? timeOf(runs[0] ?? "") : undefined;
  return (
    <>
      <span className={form.label}>
        {shared === undefined ? "Next runs" : `Next runs, each at ${shared}`}
      </span>
      <div className={styles.runDays}>
        {days.map(({ day, times }) => (
          <span key={day} className={styles.runChip}>
            <b>{day}</b>
            {shared === undefined ? ` ${times.join(", ")}` : null}
          </span>
        ))}
      </div>
    </>
  );
}

// "Every [week] on [Mo] at [9:00 AM]", with the coming week's runs under it.
function ScheduleFields({
  value,
  set,
  preview,
}: {
  value: WhenForm;
  set: Set;
  preview: AutomationPreview | undefined;
}) {
  const [dates, setDates] = useState(value.starts !== undefined || value.ends.kind !== "never");
  const repeat: Repeat = value.preset === "hours" ? `hours:${value.every}` : value.preset;
  const once = value.preset === "once";
  const time = <TimeField label="Time" value={value.time} onChange={(time) => set({ time })} />;
  return (
    <div className={styles.panel}>
      <div className={styles.sentenceLine}>
        {once ? null : <span>Every</span>}
        <Dropdown
          inline
          label="How often"
          value={repeat}
          options={REPEATS}
          shown={once ? "Once" : undefined}
          onChange={(picked) =>
            picked.startsWith("hours:")
              ? set({ preset: "hours", every: Number(picked.slice(6)) })
              : set({ preset: picked as Schedule["repeat"] })
          }
        />
        {value.preset === "weekly" ? (
          <>
            <span>on</span>
            {WEEK.map((day) => (
              <button
                key={day}
                type="button"
                className={styles.day}
                aria-pressed={value.days.includes(day)}
                aria-label={DAY_NAMES[day]}
                onClick={() =>
                  set({
                    days: value.days.includes(day)
                      ? value.days.filter((each) => each !== day)
                      : [...value.days, day],
                  })
                }
              >
                {DAY_NAMES[day]?.slice(0, 2)}
              </button>
            ))}
          </>
        ) : null}
        {value.preset === "monthly" ? (
          <>
            <span>on the</span>
            <Dropdown
              inline
              label="Day of the month"
              value={String(value.day)}
              options={[
                ...Array.from({ length: 28 }, (_, index) => ({
                  value: String(index + 1),
                  label: ordinal(index + 1),
                })),
                { value: "last", label: "last day" },
              ]}
              onChange={(day) => set({ day: day === "last" ? "last" : Number(day) })}
            />
          </>
        ) : null}
        {once ? (
          <>
            <span>on</span>
            <DateField label="Date" value={value.date} onChange={(date) => set({ date })} />
          </>
        ) : null}
        {value.preset === "hours" ? (
          <>
            <span>from</span>
            <TimeField label="First run" value={value.from} onChange={(from) => set({ from })} />
            <span>to</span>
            <TimeField
              label="Last run"
              value={value.until ?? "23:00"}
              onChange={(until) => set({ until })}
            />
          </>
        ) : (
          <>
            <span>at</span>
            {time}
          </>
        )}
      </div>
      <div className={styles.nextRuns} aria-live="polite">
        {preview?.problem !== undefined ? (
          <span className={styles.problem}>{preview.problem}</span>
        ) : (preview?.nextRuns.length ?? 0) > 0 ? (
          <NextRuns runs={preview?.nextRuns ?? []} />
        ) : null}
      </div>
      {once ? null : (
        <div className={styles.panelFoot}>
          {dates ? <StartEnd value={value} set={set} /> : <span>{endText(value)}</span>}
          {dates ? null : (
            <button type="button" className={styles.link} onClick={() => setDates(true)}>
              Set a start or end date
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function AfterLine({ automation }: { automation: AutomationRecord }) {
  const who = useWho(automation.task);
  const when = useWhenText(automation);
  return (
    <>
      {when}, run by {who.name}
    </>
  );
}

// The other automations as cards, how that run must end, and the order they run in.
function AfterFields({ id, value, set }: { id: string | undefined; value: WhenForm; set: Set }) {
  const others = (useAutomations() ?? []).filter((one) => one.id !== id);
  const earlier = others.find((one) => one.id === value.afterId);
  if (others.length === 0) {
    return (
      <div className={styles.panel}>
        <p className={form.hint}>Save another automation first. This one can then run after it.</p>
      </div>
    );
  }
  return (
    <div className={styles.panel}>
      <div className={styles.panelHead}>
        <span className={form.label}>Runs after</span>
        <span className={form.hint}>Up to 5 can run one after another</span>
      </div>
      <OptionRows
        name="runs-after"
        label="The automation it runs after"
        value={value.afterId}
        onChange={(afterId) => set({ afterId })}
        options={others.map((one) => ({
          value: one.id,
          title: one.name,
          description: <AfterLine automation={one} />,
        }))}
      />
      <span className={form.label}>Run this one when that run</span>
      <Segments
        label="How that run must end"
        value={value.outcome}
        options={[
          { value: "done", label: "Finishes well" },
          { value: "any", label: "Ends, however it went" },
        ]}
        onChange={(outcome) => set({ outcome })}
      />
      {earlier === undefined ? null : (
        <div className={styles.chain}>
          <span className={styles.chainStep}>
            <b>{earlier.name}</b>
            <AfterLine automation={earlier} />
          </span>
          <ArrowDown size={14} aria-hidden />
          <span className={`${styles.chainStep} ${styles.chainThis}`}>
            <b>This automation</b>
            Then runs, {value.outcome === "done" ? "if it finished well" : "however it ended"}
          </span>
        </div>
      )}
    </div>
  );
}

function FolderFields({ value, set }: { value: WhenForm; set: Set }) {
  return (
    <div className={styles.panel}>
      <span className={form.label}>Folder</span>
      <FolderField
        label="Folder to watch"
        value={value.folder}
        onChange={(folder) => set({ folder })}
      />
      <SwitchRow
        label="Include its subfolders"
        on={value.subfolders}
        onChange={(subfolders) => set({ subfolders })}
      />
      <p className={form.hint}>
        Only new files start a run. Files this automation's runs make don't.
      </p>
    </div>
  );
}

function GitHubFields({ value, set }: { value: WhenForm; set: Set }) {
  const github = useGitHubApp();
  if (github === undefined) {
    return (
      <div className={styles.panel}>
        <p className={form.hint}>Add the GitHub app in Connectors first.</p>
        <Button onClick={() => navigate({ name: "connectors" })}>Open Connectors</Button>
      </div>
    );
  }
  return (
    <div className={styles.panel}>
      <div className={styles.fieldPair}>
        <label className={form.field}>
          <span className={form.label}>Repository</span>
          <input
            className={form.input}
            placeholder="owner/name"
            spellCheck={false}
            value={value.repo}
            onChange={(event) => set({ repo: event.target.value })}
          />
        </label>
        <div className={form.field}>
          <span className={form.label}>Start a run for new</span>
          <Segments
            label="Start a run for new"
            value={value.watch}
            options={[
              { value: "issues", label: "Issues" },
              { value: "pulls", label: "Pull requests" },
              { value: "both", label: "Both" },
            ]}
            onChange={(watch) => set({ watch })}
          />
        </div>
      </div>
      <p className={form.hint}>
        Checked every 5 minutes with the GitHub app from Connectors. Issues and pull requests
        already there don't start a run.
      </p>
    </div>
  );
}

function FeedFields({ value, set }: { value: WhenForm; set: Set }) {
  return (
    <div className={styles.panel}>
      <label className={form.field}>
        <span className={form.label}>Feed address</span>
        <input
          className={form.input}
          type="url"
          placeholder="https://example.com/feed.xml"
          spellCheck={false}
          value={value.url}
          onChange={(event) => set({ url: event.target.value })}
        />
      </label>
      <p className={form.hint}>Checked every 15 minutes. Posts already there don't start a run.</p>
    </div>
  );
}

// The chosen way's own fields; the app watch has a section of its own (AppWatch).
export function WhenFields({
  id,
  value,
  set,
  preview,
}: {
  id: string | undefined;
  value: WhenForm;
  set: Set;
  preview: AutomationPreview | undefined;
}) {
  switch (value.mode) {
    case "schedule":
      return <ScheduleFields value={value} set={set} preview={preview} />;
    case "after":
      return <AfterFields id={id} value={value} set={set} />;
    case "folder":
      return <FolderFields value={value} set={set} />;
    case "github":
      return <GitHubFields value={value} set={set} />;
    case "feed":
      return <FeedFields value={value} set={set} />;
    case "check":
      return null;
  }
}
