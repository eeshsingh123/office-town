import type { AutomationRecord, AutomationRun, RunStatus } from "@office-town/contract";
import { Pill, type PillTone } from "../../ui/Pill.tsx";
import { useWhenText } from "./parts.tsx";
import { RUN_LABELS, runTime } from "./words.ts";

const TONES: Record<RunStatus, PillTone> = {
  waiting: "muted",
  skipped: "muted",
  queued: "muted",
  working: "accent",
  needs: "warn",
  review: "review",
  done: "ok",
  failed: "bad",
  stopped: "bad",
};

// A run that ended with nothing new finished well, quietly (D-131).
const quietEnd = (run: AutomationRun) =>
  run.quiet === true && (run.status === "done" || run.status === "review");

export function RunPill({ run }: { run: AutomationRun }) {
  return quietEnd(run) ? (
    <Pill tone="muted">Nothing new</Pill>
  ) : (
    <Pill tone={TONES[run.status]}>{RUN_LABELS[run.status]}</Pill>
  );
}

// One status per automation: what waits on the user first, then its latest run.
export function AutomationPill({ automation }: { automation: AutomationRecord }) {
  if (automation.paused !== undefined) return <Pill tone="bad">Paused</Pill>;
  if (!automation.enabled) return <Pill tone="muted">Off</Pill>;
  const latest = automation.latestRun;
  if (latest === undefined) return <Pill tone="muted">On</Pill>;
  return <RunPill run={latest} />;
}

// The list's line under the pill: only why it waits, when it does.
export function causeOf(automation: AutomationRecord): string | undefined {
  const { paused, latestRun: latest } = automation;
  if (paused !== undefined) return paused.reason;
  if (latest?.status === "needs") return `Run ${latest.number} is waiting for you`;
  if (latest?.status === "waiting") return latest.reason ?? "Waiting to start";
  return undefined;
}

// The list's run column: a label over a time, "Next run" over "Tomorrow 9:00 AM".
export function runsOf(automation: AutomationRecord): {
  label: string;
  value: string;
  // What the last look found, under the time, such as "Nothing new".
  note?: string;
} {
  const { latestRun: latest, trigger, lastLook } = automation;
  const last = {
    label: "Last run",
    value: latest === undefined ? "Never" : runTime(latest.createdAt),
  };
  if (latest?.status === "working" || latest?.status === "queued") {
    return { label: "Started", value: runTime(latest.createdAt) };
  }
  if (!automation.enabled || automation.paused !== undefined) return last;
  if (trigger.kind === "event") {
    if (lastLook === undefined) return { label: "Last checked", value: "Not yet" };
    const note = lastLook.found === 0 ? "Nothing new" : `${lastLook.found} new`;
    return { label: "Last checked", value: runTime(lastLook.at), note };
  }
  if (trigger.kind === "after") return last;
  return {
    label: "Next run",
    value: automation.nextRunAt === undefined ? "None left" : runTime(automation.nextRunAt),
  };
}

// The one line under it: the cause when it waits on the user, else what happens next. A last
// look's find is a part of its own (D-170).
export function useStatusLine(automation: AutomationRecord): string | [string, string] {
  const when = useWhenText(automation);
  const { paused, latestRun: latest, trigger, lastLook } = automation;
  if (paused !== undefined) return paused.reason;
  if (!automation.enabled) {
    return latest === undefined ? "Never ran" : `Last run ${runTime(latest.createdAt)}`;
  }
  if (latest?.status === "needs") return `Run ${latest.number} is waiting for you`;
  if (latest?.status === "working") return `Started ${runTime(latest.createdAt)}`;
  if (latest?.status === "waiting") return latest.reason ?? "Waiting to start";
  if (trigger.kind === "event") {
    if (lastLook === undefined) return "Watching";
    const found = lastLook.found === 0 ? "Nothing new" : `${lastLook.found} new`;
    return [`Checked ${runTime(lastLook.at)}`, found];
  }
  if (trigger.kind === "after") return when;
  return automation.nextRunAt === undefined
    ? "No more runs"
    : `Next ${runTime(automation.nextRunAt)}`;
}
