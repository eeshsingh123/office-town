import {
  CHECK_MINUTES,
  type EventSourceConfig,
  eventSourceSchema,
  type Schedule,
  type ScheduleEnd,
  type Trigger,
} from "@office-town/contract";
import { localZone } from "./words.ts";

// The six ways a run starts, one card each on the setup page.
export type WhenMode = "schedule" | "check" | "folder" | "github" | "feed" | "after";

type Watch = Extract<EventSourceConfig, { kind: "github" }>["watch"];
export type WatchedApp = NonNullable<Extract<EventSourceConfig, { kind: "check" }>["app"]>;

export interface WhenForm {
  mode: WhenMode;
  preset: Schedule["repeat"];
  time: string;
  days: number[];
  day: number | "last";
  every: number;
  from: string;
  until: string | undefined;
  date: string;
  timeZone: string;
  starts: string | undefined;
  ends: ScheduleEnd;
  app: WatchedApp | undefined;
  look: string;
  everyMinutes: number;
  folder: string | undefined;
  subfolders: boolean;
  repo: string;
  watch: Watch;
  url: string;
  afterId: string | undefined;
  outcome: "done" | "any";
}

const pad = (value: number) => String(value).padStart(2, "0");
export const isoDay = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const today = () => isoDay(new Date());

export const blankWhen = (): WhenForm => ({
  mode: "schedule",
  preset: "weekdays",
  time: "09:00",
  days: [1],
  day: 1,
  every: 2,
  from: "08:00",
  until: "18:00",
  date: today(),
  timeZone: localZone(),
  starts: undefined,
  ends: { kind: "never" },
  app: undefined,
  look: "",
  everyMinutes: CHECK_MINUTES.first,
  folder: undefined,
  subfolders: true,
  repo: "",
  watch: "issues",
  url: "",
  afterId: undefined,
  outcome: "done",
});

export function scheduleOf(when: WhenForm): Schedule {
  switch (when.preset) {
    case "daily":
    case "weekdays":
      return { repeat: when.preset, time: when.time };
    case "weekly":
      return { repeat: "weekly", days: when.days.length === 0 ? [1] : when.days, time: when.time };
    case "monthly":
      return { repeat: "monthly", day: when.day, time: when.time };
    case "hours":
      return {
        repeat: "hours",
        every: when.every,
        from: when.from,
        ...(when.until === undefined ? {} : { until: when.until }),
      };
    case "once":
      return { repeat: "once", date: when.date, time: when.time };
  }
}

// Undefined until the chosen way has what it needs. An app watch is set up with its app; only
// those saved before apps were named have none (D-144).
function sourceOf(when: WhenForm, githubId: string | undefined): EventSourceConfig | undefined {
  if (when.mode === "check" && when.app === undefined) return undefined;
  const config =
    when.mode === "folder"
      ? { kind: "folder", path: when.folder, subfolders: when.subfolders }
      : when.mode === "check"
        ? { kind: "check", app: when.app, look: when.look, everyMinutes: when.everyMinutes }
        : when.mode === "github"
          ? { kind: "github", connectorId: githubId, repo: when.repo.trim(), watch: when.watch }
          : { kind: "feed", url: when.url.trim() };
  const parsed = eventSourceSchema.safeParse(config);
  return parsed.success ? parsed.data : undefined;
}

// The GitHub app's id, for a GitHub watch: the app holds its key.
export function triggerOf(when: WhenForm, githubId?: string): Trigger | undefined {
  if (when.mode === "after") {
    return when.afterId === undefined
      ? undefined
      : { kind: "after", automationId: when.afterId, outcome: when.outcome };
  }
  if (when.mode !== "schedule") {
    const source = sourceOf(when, githubId);
    return source === undefined ? undefined : { kind: "event", source };
  }
  const once = when.preset === "once";
  return {
    kind: "schedule",
    schedule: scheduleOf(when),
    timeZone: when.timeZone,
    ...(when.starts === undefined || once ? {} : { starts: when.starts }),
    ends: once ? { kind: "never" } : when.ends,
  };
}

function eventWhen(blank: WhenForm, source: EventSourceConfig): WhenForm {
  switch (source.kind) {
    case "folder":
      return { ...blank, mode: "folder", folder: source.path, subfolders: source.subfolders };
    case "check":
      return {
        ...blank,
        mode: "check",
        app: source.app,
        look: source.look,
        everyMinutes: source.everyMinutes,
      };
    case "github":
      return { ...blank, mode: "github", repo: source.repo, watch: source.watch };
    case "feed":
      return { ...blank, mode: "feed", url: source.url };
  }
}

export function whenOf(trigger: Trigger): WhenForm {
  const blank = blankWhen();
  if (trigger.kind === "event") return eventWhen(blank, trigger.source);
  if (trigger.kind === "after") {
    return { ...blank, mode: "after", afterId: trigger.automationId, outcome: trigger.outcome };
  }
  const { schedule } = trigger;
  const base = {
    ...blank,
    preset: schedule.repeat,
    timeZone: trigger.timeZone,
    starts: trigger.starts,
    ends: trigger.ends,
  };
  switch (schedule.repeat) {
    case "daily":
    case "weekdays":
      return { ...base, time: schedule.time };
    case "weekly":
      return { ...base, time: schedule.time, days: schedule.days };
    case "monthly":
      return { ...base, time: schedule.time, day: schedule.day };
    case "hours":
      return { ...base, every: schedule.every, from: schedule.from, until: schedule.until };
    case "once":
      return { ...base, date: schedule.date, time: schedule.time };
  }
}

// What the chosen way still needs, in one sentence.
export function whenMissing(when: WhenForm, githubId: string | undefined): string {
  switch (when.mode) {
    case "schedule":
      return "Choose when it runs.";
    case "check":
      return when.app === undefined ? "Choose the app to watch." : "Say what to look for.";
    case "folder":
      return "Choose the folder to watch.";
    case "github":
      return githubId === undefined
        ? "Add the GitHub app in Connectors first."
        : "Write the repository as owner/name.";
    case "feed":
      return "Write the feed's address, starting with https://.";
    case "after":
      return "Choose the automation it runs after.";
  }
}
