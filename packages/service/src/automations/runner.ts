import {
  type AutomationPause,
  type AutomationRecord,
  type AutomationRun,
  CHAIN_DEPTH,
  type Change,
  EVENTS_A_RUN,
  type TaskRecord,
  type TrialItem,
  type Trigger,
} from "@office-town/contract";
import { isChiefTask } from "../chief/chief.ts";
import { stopChiefGoal } from "../chief/goals.ts";
import type { NameTask } from "../drafts/title.ts";
import type { Notifier } from "../notify/notifier.ts";
import { type Wait, waitOn } from "../queue/admission.ts";
import type { AdmissionQueue } from "../queue/admission-queue.ts";
import { guarded } from "../safely.ts";
import { goneModelText, readGoneModel } from "../team/gone-models.ts";
import type { TeamContext } from "../team/members.ts";
import { resultOf, statusOf, topSession } from "../team/task-state.ts";
import { markDone, stopTeam } from "../team/team-tasks.ts";
import { Clock, catchUp, LATE_MS, missedSince, nextRuns } from "./clock.ts";
import { saveResult } from "./results.ts";
import { claimantOf, goneReason, pastShare, runAgentsOf, startRunTask } from "./run-task.ts";

const HOUR_MS = 60 * 60 * 1000;
const FAILURES_TO_PAUSE = 3;
const SWEEP_MS = 60_000;
// Bounds a chain or a burst of Run now: no automation starts more often than this in a day.
const MOST_RUNS_A_DAY = 48;

// How the queue's own wait reasons begin (queue/admission.ts).
const WAITING = "Waiting:";

const runsText = (count: number) => (count === 1 ? "1 run was" : `${count} runs were`);

type FireBy = AutomationRun["by"];

// Every start of an automation, whatever its trigger: write the run under its key, check its own
// rules, then hand it to the admission queue (D-125). The run record is the truth.
export class Runner {
  readonly #context: TeamContext;
  readonly #notifier: Notifier;
  readonly #nameTask: NameTask;
  readonly #clock: Clock;
  #queue: AdmissionQueue | undefined;
  #sweep: NodeJS.Timeout | undefined;

  constructor(context: TeamContext, notifier: Notifier, nameTask: NameTask) {
    this.#context = context;
    this.#notifier = notifier;
    this.#nameTask = nameTask;
    const { automations } = context.store;
    this.#clock = new Clock(
      () => automations.earliestNextRun(),
      (now) => automations.due(now),
      (due) => {
        const failures = this.#eachScheduled(due);
        if (failures.length > 0) throw new AggregateError(failures, "Some runs could not start.");
      },
    );
  }

  // Once the queue exists: carry on from the last launch, then follow every change.
  use(queue: AdmissionQueue): void {
    this.#queue = queue;
    const { store } = this.#context;
    store.subscribe((change) => this.#changed(change));
    guarded("Could not carry on the runs from the last launch.", () => this.#recover())();
    for (const { id, name } of store.automations.list()) {
      guarded(`Could not plan the next run of ${name}.`, () => this.refreshNext(id))();
    }
    this.#clock.arm();
    this.#sweep = setInterval(
      guarded("Could not end the runs no one answered.", () => this.#endUnanswered()),
      SWEEP_MS,
    );
    this.#sweep.unref();
  }

  stop(): void {
    this.#clock.stop();
    clearInterval(this.#sweep);
  }

  // The next run from now, for one that is on, not paused and on a schedule.
  refreshNext(automationId: string): void {
    const { automations } = this.#context.store;
    const automation = automations.get(automationId);
    if (automation === undefined) return;
    const { trigger } = automation;
    const next =
      automation.enabled && automation.paused === undefined && trigger.kind === "schedule"
        ? this.#nextOf(automation, trigger)
        : undefined;
    automations.setNextRun(automationId, next);
    this.#clock.arm();
  }

  runNow(automationId: string): AutomationRun | undefined {
    const automation = this.#context.store.automations.get(automationId);
    if (automation === undefined) return undefined;
    return this.fire(automation, new Date(), "now", 0);
  }

  cancel(runId: string, reason = "Cancelled."): void {
    const run = this.#context.store.automations.getRun(runId);
    if (run?.status !== "waiting") return;
    this.#context.store.automations.updateRun(runId, {
      status: "skipped",
      reason,
      endedAt: new Date().toISOString(),
    });
    this.#queue?.cancel({ kind: "run", runId }, reason);
  }

  // Turning it off or a pause: what waits is skipped; a run at work finishes.
  cancelWaiting(automationId: string, reason: string): void {
    for (const run of this.#context.store.automations.openRuns(automationId)) {
      if (run.status === "waiting") this.cancel(run.id, reason);
    }
  }

  // What a source saw goes to the run still waiting, else a new one; while a run works, it waits
  // for the run to end (D-128). So a burst is one run, and nothing seen is lost or run twice.
  fireEvents(automationId: string): void {
    const { automations, automationEvents } = this.#context.store;
    const automation = automations.get(automationId);
    const pending = automationEvents.pending(automationId);
    if (automation === undefined || pending === undefined) return;
    if (!automation.enabled || automation.paused !== undefined) return;
    const open = automations.openRuns(automationId);
    const waiting = open.find((run) => run.status === "waiting");
    if (waiting !== undefined) {
      const joined = automationEvents.attach(
        automationId,
        waiting.id,
        EVENTS_A_RUN - (waiting.events ?? 0),
      );
      if (joined > 0) automations.updateRun(waiting.id, { events: (waiting.events ?? 0) + joined });
      return;
    }
    if (open.length > 0) return;
    // The first thing seen is the run's key; a later one if that time already has a run.
    const latest =
      automation.latestRun === undefined ? 0 : Date.parse(automation.latestRun.scheduledFor);
    const slot = new Date(Math.max(pending.first, latest + 1));
    this.fire(automation, slot, "event", pending.depth);
  }

  // Things that arrived while Office Town was closed, longer ago than its catch-up window.
  missedEvents(automationId: string, count: number): void {
    const automation = this.#context.store.automations.get(automationId);
    if (automation === undefined) return;
    this.#context.store.automations.addRun({
      automationId,
      scheduledFor: new Date(),
      by: "event",
      depth: 0,
      status: "skipped",
      missed: count,
      reason: `${count === 1 ? "1 thing" : `${count} things`} arrived while Office Town was closed, too long ago to catch up.`,
    });
  }

  // Retry or Run now on things it found: one run with just them. Refused while one of them is in a
  // run still open, so a thing never runs twice at once (D-145).
  runFound(automationId: string, keys: readonly string[]): AutomationRun | string {
    const { automations, automationEvents } = this.#context.store;
    const automation = automations.get(automationId);
    if (automation === undefined) return "Its automation was deleted.";
    const open = automationEvents.openRunOf(automationId, keys);
    if (open !== undefined) return `It is already in run ${open}.`;
    if (automationEvents.runnable(automationId, keys) === 0) {
      return "Its details are no longer kept, so it can't run again.";
    }
    return (
      this.fire(automation, new Date(), "now", 0, undefined, keys) ?? "It is already running now."
    );
  }

  // What Check now found before saving: already seen, so only newer things start runs; or run at
  // once when the user asks (D-144).
  takeSeen(
    automationId: string,
    seen: { at: string; items: readonly TrialItem[] },
    run: boolean,
  ): AutomationRun | string | undefined {
    const { automations, automationEvents } = this.#context.store;
    automationEvents.take(
      automationId,
      seen.items.map(({ key, title, from, text, at }) => ({
        key,
        title,
        from,
        text,
        at: Date.parse(at),
      })),
      true,
    );
    automations.setLastLook(automationId, { at: seen.at, found: seen.items.length });
    if (!run || seen.items.length === 0) return undefined;
    return this.runFound(
      automationId,
      seen.items.map((item) => item.key),
    );
  }

  // Undefined when that slot already fired. `keys` are found things this run takes.
  fire(
    automation: AutomationRecord,
    slot: Date,
    by: FireBy,
    depth: number,
    note?: { reason: string; missed?: number },
    keys?: readonly string[],
  ): AutomationRun | undefined {
    const { automations } = this.#context.store;
    const skipped = this.#skipReason(automation, depth);
    const waitUntil = new Date(Date.now() + automation.rules.waitHours * HOUR_MS);
    const run = automations.addRun({
      automationId: automation.id,
      scheduledFor: slot,
      by,
      depth,
      status: skipped === undefined ? "waiting" : "skipped",
      ...(skipped === undefined
        ? { waitUntil, ...(note === undefined ? {} : note) }
        : { reason: skipped }),
    });
    if (run === undefined) return undefined;
    // Before the queue sees it, which may start it at once: its prompt is filled in at start.
    const { automationEvents } = this.#context.store;
    const events =
      keys !== undefined
        ? automationEvents.attachKeys(automation.id, run.id, keys)
        : by === "event"
          ? automationEvents.attach(automation.id, run.id, EVENTS_A_RUN)
          : 0;
    const written = events > 0 ? (automations.updateRun(run.id, { events }) ?? run) : run;
    if (written.status === "waiting") this.#queue?.add({ kind: "run", runId: run.id }, waitUntil);
    return written;
  }

  waitFor(runId: string): Wait | undefined {
    const { store } = this.#context;
    const run = store.automations.getRun(runId);
    const automation = run === undefined ? undefined : store.automations.get(run.automationId);
    if (run === undefined || automation === undefined) return undefined;
    return waitOn(store, claimantOf(store, automation, run), undefined, automation.rules.waitHours);
  }

  async start(runId: string): Promise<void> {
    const { store } = this.#context;
    const run = store.automations.getRun(runId);
    if (run === undefined) throw new Error("The run was deleted.");
    const automation = store.automations.get(run.automationId);
    if (automation === undefined) throw new Error("Its automation was deleted.");
    const gone = goneReason(store, automation);
    if (gone !== undefined) {
      this.pause(automation, gone.reason, gone.fix);
      throw new Error(gone.reason);
    }
    // It does not run on a model that is gone, and waits in Needs you for another (D-155).
    const saved = runAgentsOf(store, automation).map(({ settings }) => settings);
    const goneModel = await readGoneModel(this.#context.readCatalog, saved);
    if (goneModel !== undefined) {
      const reason = goneModelText(goneModel);
      const { harness, environment, model } = goneModel;
      this.cancel(run.id, `Not run: ${reason}`);
      this.pause(automation, reason, "model", { harness, environment, id: model });
      throw new Error(reason);
    }
    const taskId = await startRunTask(this.#context, automation, run, this.#nameTask);
    const entry = this.#queue?.entryOf({ kind: "run", runId });
    if (entry !== undefined) store.queue.setTask(entry.id, taskId);
    const task = store.getTask(taskId);
    if (task !== undefined) this.#follow(task);
  }

  #skipReason(automation: AutomationRecord, depth: number): string | undefined {
    const { automations } = this.#context.store;
    const past = pastShare(this.#context.store, automation);
    if (past !== undefined) return past;
    if (depth > CHAIN_DEPTH) {
      return `At most ${CHAIN_DEPTH} automations can run one after another.`;
    }
    const open = automations.openRuns(automation.id);
    const waiting = open.find((run) => run.status === "waiting");
    if (waiting !== undefined) return `Run ${waiting.number} was still waiting.`;
    const asking = open.find((run) => run.status === "needs");
    if (asking !== undefined && automation.rules.answerWithinHours === null) {
      return `Run ${asking.number} is still waiting for you.`;
    }
    const ran = automations
      .runs(automation.id, { limit: MOST_RUNS_A_DAY * 2 })
      .runs.filter(
        (run) => run.status !== "skipped" && Date.now() - Date.parse(run.createdAt) < 24 * HOUR_MS,
      );
    if (ran.length >= MOST_RUNS_A_DAY) return `It already ran ${MOST_RUNS_A_DAY} times today.`;
    return undefined;
  }

  // A schedule that cannot be read, such as in an unknown time zone, pauses only its automation.
  #nextOf(
    automation: AutomationRecord,
    trigger: Extract<Trigger, { kind: "schedule" }>,
  ): Date | undefined {
    try {
      return nextRuns(trigger, new Date(), 1, new Date(automation.createdAt))[0];
    } catch (error) {
      console.error(`Could not read the schedule of ${automation.name}.`, error);
      this.pause(automation, "Its schedule can't be read. Edit it to set its times again.", "edit");
      return undefined;
    }
  }

  // One that fails never holds back the others; returns what went wrong.
  #eachScheduled(due: readonly AutomationRecord[]): unknown[] {
    return due.flatMap((automation) => {
      try {
        this.#scheduled(automation);
        return [];
      } catch (error) {
        return [error];
      }
    });
  }

  // Due on its schedule: on time, or late after a close or a sleep.
  #scheduled(automation: AutomationRecord): void {
    const { trigger, nextRunAt } = automation;
    if (trigger.kind !== "schedule" || nextRunAt === undefined) return;
    const slot = new Date(nextRunAt);
    const now = new Date();
    const missed = missedSince(trigger, slot, now);
    if (missed === undefined || (missed.count === 1 && now.getTime() - slot.getTime() <= LATE_MS)) {
      this.fire(automation, slot, "schedule", 0);
    } else if (catchUp(missed, automation.rules.catchUpHours, now)) {
      const earlier = missed.count - 1;
      this.fire(automation, missed.latest, "schedule", 0, {
        reason:
          earlier === 0
            ? "Ran late: Office Town was closed or asleep at its time."
            : `Ran late. ${runsText(earlier)} missed while Office Town was closed.`,
        ...(earlier === 0 ? {} : { missed: earlier }),
      });
    } else {
      this.#context.store.automations.addRun({
        automationId: automation.id,
        scheduledFor: missed.latest,
        by: "schedule",
        depth: 0,
        status: "skipped",
        missed: missed.count,
        reason: `${runsText(missed.count)} missed while Office Town was closed.`,
      });
      this.#notifier.notify(
        "automation",
        undefined,
        `${automation.name} missed ${missed.count === 1 ? "a run" : `${missed.count} runs`}`,
        "Office Town was closed.",
      );
    }
    this.refreshNext(automation.id);
  }

  #changed(change: Change): void {
    if (change.type === "task") this.#follow(change.task);
    if (change.type === "task.deleted") this.#endOrphans();
    if (change.type === "queue" && change.entry.what.kind === "run") this.#queued(change.entry);
    if (
      change.type === "department.removed" ||
      change.type === "department" ||
      change.type === "automation.removed"
    ) {
      this.#checkGone();
    }
    if (change.type === "agent" || change.type === "department") this.#modelPicked();
  }

  // Another model picked anywhere, such as on the agent's profile, answers a "model" pause.
  #modelPicked(): void {
    const { store } = this.#context;
    for (const automation of store.automations.list()) {
      const gone = automation.paused?.model;
      if (gone === undefined) continue;
      const still = runAgentsOf(store, automation).some(
        ({ settings }) => settings.harness === gone.harness && settings.model === gone.id,
      );
      if (still) continue;
      store.automations.setPaused(automation.id, undefined);
      this.refreshNext(automation.id);
    }
  }

  // A run whose task was deleted before it was over ends with it.
  #endOrphans(): void {
    const { automations } = this.#context.store;
    for (const run of automations.orphanRuns()) {
      automations.updateRun(run.id, {
        status: "stopped",
        reason: "Task deleted.",
        endedAt: new Date().toISOString(),
      });
    }
  }

  #queued(entry: Extract<Change, { type: "queue" }>["entry"]): void {
    if (entry.what.kind !== "run") return;
    const { automations } = this.#context.store;
    const run = automations.getRun(entry.what.runId);
    if (run?.status !== "waiting") return;
    if (entry.state === "skipped" || entry.state === "cancelled") {
      automations.updateRun(run.id, {
        status: "skipped",
        ...(entry.reason === undefined ? {} : { reason: entry.reason }),
        endedAt: new Date().toISOString(),
      });
    } else if (entry.state === "waiting" && entry.reason !== undefined) {
      automations.updateRun(run.id, { reason: entry.reason });
    }
  }

  // A run shows its task's own status (D-125).
  #follow(task: TaskRecord): void {
    const { store } = this.#context;
    if (task.origin?.kind !== "automation") return;
    const run = store.automations.getRun(task.origin.runId);
    if (run === undefined) return;
    const status = statusOf(this.#context.store, task);
    // Once over, it still shows its task's status, such as Done after a review.
    if (run.endedAt !== undefined) {
      store.automations.updateRun(run.id, { status });
      return;
    }
    // An interrupted run waits to resume; only a real end counts.
    const ended = task.state === "ended" || status === "review";
    const updated = store.automations.updateRun(run.id, {
      status,
      taskId: task.id,
      // The queue's wait was for the start; a note of its own, such as running late, stays.
      ...(run.status === "waiting"
        ? {
            waitUntil: undefined,
            ...(run.reason?.startsWith(WAITING) === true ? { reason: undefined } : {}),
          }
        : {}),
      ...(ended ? { endedAt: new Date().toISOString() } : {}),
    });
    if (ended && updated !== undefined) this.#ended(updated, task);
  }

  #ended(run: AutomationRun, task: TaskRecord): void {
    const { store } = this.#context;
    const automation = store.automations.get(run.automationId);
    if (automation === undefined) return;
    const finished = run.status === "review" || run.status === "done";
    // Nothing new counts as finished well, yet keeps no result and asks for no review (D-131).
    const quiet = finished && run.quiet === true;
    if (run.status === "failed") {
      const failures = automation.failures + 1;
      store.automations.setFailures(automation.id, failures);
      if (failures >= FAILURES_TO_PAUSE) {
        this.pause(automation, `It failed ${FAILURES_TO_PAUSE} times in a row.`, "turn-on");
      }
    } else if (finished && automation.failures > 0) {
      store.automations.setFailures(automation.id, 0);
    }
    if (finished) {
      // Its prompt held what started it; a finished run keeps only what lists it (D-145).
      store.automationEvents.forget(run.id);
      if (automation.rules.saveResult && !quiet) {
        saveResult(store, automation, run, resultOf(store, task));
      }
      if ((quiet || !automation.rules.review) && run.status === "review") {
        markDone(this.#context, task.id).catch((error: unknown) => {
          console.error(`Could not mark run ${run.number} of ${automation.name} done.`, error);
        });
      }
    }
    for (const next of store.automations.list()) {
      const { trigger } = next;
      if (trigger.kind !== "after" || trigger.automationId !== automation.id) continue;
      if (!next.enabled || next.paused !== undefined) continue;
      if (trigger.outcome === "done" && (!finished || quiet)) continue;
      this.fire(next, new Date(), "chain", run.depth + 1);
    }
    this.#notifier.runEnded(automation, run, finished ? resultOf(store, task) : "");
    // What its source saw while this run worked starts the next one.
    if (automation.trigger.kind === "event") this.fireEvents(automation.id);
  }

  pause(
    automation: AutomationRecord,
    reason: string,
    fix: AutomationPause["fix"],
    model?: AutomationPause["model"],
  ): void {
    const { automations } = this.#context.store;
    if (automation.paused?.reason === reason) return;
    automations.setPaused(automation.id, {
      reason,
      fix,
      ...(model === undefined ? {} : { model }),
    });
    this.cancelWaiting(automation.id, "Not run: the automation is paused.");
    this.refreshNext(automation.id);
    this.#notifier.automationPaused(automation, reason);
  }

  #checkGone(): void {
    const { store } = this.#context;
    for (const automation of store.automations.list()) {
      if (!automation.enabled || automation.paused !== undefined) continue;
      const gone = goneReason(store, automation);
      if (gone !== undefined) this.pause(automation, gone.reason, gone.fix);
    }
  }

  // Waiting runs go back to the queue with their own deadline; runs cut off at work resume
  // through it on their own, as the user's own tasks wait for Home's card (D-125).
  #recover(): void {
    const { store } = this.#context;
    const now = Date.now();
    this.#endOrphans();
    for (const run of store.automations.unendedRuns()) {
      if (run.status === "waiting" && run.taskId === undefined) {
        const until = run.waitUntil === undefined ? now : Date.parse(run.waitUntil);
        if (until <= now) {
          store.automations.updateRun(run.id, {
            status: "skipped",
            reason: "Its wait ran out while Office Town was closed.",
            endedAt: new Date().toISOString(),
          });
        } else this.#queue?.add({ kind: "run", runId: run.id }, new Date(until));
        continue;
      }
      const task = run.taskId === undefined ? undefined : store.getTask(run.taskId);
      if (task === undefined) continue;
      const top = topSession(task, store.listSessions(task.id));
      if (top?.status === "interrupted" && task.paused === undefined) {
        // A chief's goal brings its cut-off parts along, as Home's card would.
        const parts = store.listPieces(task.id).flatMap((piece) => {
          const part =
            piece.pieceTaskId === undefined ? undefined : store.getTask(piece.pieceTaskId);
          const cut =
            part && topSession(part, store.listSessions(part.id))?.status === "interrupted";
          return cut && part ? [part.id] : [];
        });
        for (const id of [task.id, ...parts]) this.#queue?.add({ kind: "resume", taskId: id });
      } else this.#follow(task);
    }
    for (const failure of this.#eachScheduled(store.automations.due(now))) {
      console.error("A scheduled run could not start.", failure);
    }
  }

  // A run waiting on the user past its rule ends, so later runs can go (D-118). A part of a
  // chief's goal that asks holds its goal's run.
  #endUnanswered(): void {
    const { store } = this.#context;
    const asking = new Map<string, number>();
    for (const { taskId, event } of store.listPendingRequests().requests) {
      const at = Date.parse(event.timestamp);
      const goalId = store.getTask(taskId)?.parentTaskId ?? taskId;
      asking.set(goalId, Math.min(at, asking.get(goalId) ?? at));
    }
    for (const run of store.automations.unendedRuns()) {
      if (run.taskId === undefined) continue;
      const since = asking.get(run.taskId);
      const automation = store.automations.get(run.automationId);
      const hours = automation?.rules.answerWithinHours;
      if (since === undefined || hours == null || Date.now() - since < hours * HOUR_MS) {
        continue;
      }
      const taskId = run.taskId;
      store.automations.updateRun(run.id, {
        reason: `Stopped after ${hours === 1 ? "an hour" : `${hours} hours`} with no answer.`,
      });
      const stopping = isChiefTask(store, taskId)
        ? stopChiefGoal(this.#context, taskId)
        : stopTeam(this.#context, taskId);
      stopping.catch((error: unknown) => {
        console.error(`Could not stop run ${run.number}, unanswered.`, error);
      });
    }
  }
}
