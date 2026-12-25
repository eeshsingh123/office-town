import {
  FEED_BODY_CHARS,
  FEED_TITLE_CHARS,
  type FeedAuthor,
  type FeedPost,
  type MilestoneRecord,
  type PlanPiece,
  type SessionEvent,
  type SessionRecord,
  shownName,
  type TaskRecord,
  type UserRequestEvent,
  userRequestEventSchema,
} from "@office-town/contract";
import { accountTitle } from "../accounts/accounts.ts";
import { taskName, wantOf } from "../notify/notifier.ts";
import { redact } from "../notify/redact.ts";
import type { SessionRegistry } from "../registry/session-registry.ts";
import { guarded } from "../safely.ts";
import { draftOf, type PostDraft } from "../store/feed-store.ts";
import type { Store } from "../store/store.ts";
import { resultOf, statusOf, topSession } from "../team/task-state.ts";
import { suggestRepeat } from "./suggestions.ts";

// Changes are gathered and written together (D-138), so a burst of them is one write.
const FLUSH_MS = 250;
// An ask the level answers on its own never reaches the feed; nor does a lead's brief pause.
const SETTLES_MS = 3_000;
// Repeats closer together than this become one post.
const FOLD_MS = 5 * 60_000;
const PRUNE_MS = 60 * 60_000;
const EXCERPT_LINES = 10;

const AT_WORK = new Set(["working", "needs", "queued"]);

export const taskKey = (taskId: string) => `task:${taskId}`;
const askKey = (sessionId: string, requestId: string) => `ask:${sessionId}:${requestId}`;

export const clip = (text: string, most: number) =>
  text.length <= most ? text : `${text.slice(0, most - 1).trimEnd()}…`;

// The first lines of a result, cut at a line, with anything that looks like a secret hidden.
function excerptOf(text: string): string | undefined {
  const lines = redact(text).trim().split("\n").slice(0, EXCERPT_LINES);
  let excerpt = "";
  for (const line of lines) {
    if (excerpt.length + line.length + 1 > FEED_BODY_CHARS) break;
    excerpt = excerpt === "" ? line : `${excerpt}\n${line}`;
  }
  return excerpt.trim() === "" ? undefined : excerpt;
}

// A run's own first line, without its markdown, as an automation's headline.
function headlineOf(text: string): string | undefined {
  const line = redact(text)
    .split("\n")
    .map((each) => each.replace(/^[#>*\-\s]+|[*_`]+/g, "").trim())
    .find((each) => each !== "");
  return line === undefined ? undefined : clip(line, FEED_TITLE_CHARS);
}

const isRequest = (event: SessionEvent): event is UserRequestEvent =>
  userRequestEventSchema.safeParse(event).success;

// Office Town's own posts (D-137): a card per task at work that becomes its result, asks, stops,
// automation runs, parts and milestones. A post is a projection: the task keeps the record.
export class FeedProjector {
  readonly #store: Store;
  readonly #startedAt = Date.now();
  readonly #dirty = new Set<string>();
  readonly #jobs: (() => void)[] = [];
  readonly #timers = new Set<NodeJS.Timeout>();
  // Task ends already told in this launch; parts and milestones are kept told in the store.
  readonly #told = new Set<string>();
  #flushing: NodeJS.Timeout | undefined;
  #pruning: NodeJS.Timeout | undefined;
  // Agents still send events while they close after this stops, and a write timed then would run
  // after the store has closed, so nothing more is timed.
  #stopped = false;

  constructor(store: Store, registry: SessionRegistry) {
    this.#store = store;
    registry.subscribe(({ event }) => this.#heard(event));
    store.subscribe((change) => {
      if (change.type === "task") this.#mark(change.task.id);
      if (change.type === "piece") this.#queue(() => this.#piece(change.piece));
      if (change.type === "milestone") this.#queue(() => this.#milestone(change.milestone));
    });
  }

  // After a restart: open asks and tasks at work are checked again, and what closed is closed.
  start(): void {
    const pending = this.#store.listPendingRequests().requests;
    const waiting = new Set(
      pending.map(({ event }) => askKey(event.sessionId, event.payload.requestId)),
    );
    this.#store.feed.batch(() => {
      for (const { event } of pending) this.#ask(event);
      for (const post of this.#store.feed.openKeyed("ask:")) {
        if (!waiting.has(askKey(post.sessionId ?? "", post.requestId ?? ""))) this.#answered(post);
      }
    });
    for (const post of this.#store.feed.openKeyed("task:")) {
      if (post.taskId !== undefined) this.#mark(post.taskId);
    }
    for (const task of this.#store.listActiveTasks()) this.#mark(task.id);
    const prune = guarded("Could not clear the Feed's old posts.", () => {
      this.#store.feed.prune();
    });
    prune();
    this.#pruning = setInterval(prune, PRUNE_MS);
    this.#pruning.unref();
  }

  stop(): void {
    this.#stopped = true;
    clearTimeout(this.#flushing);
    clearInterval(this.#pruning);
    for (const timer of this.#timers) clearTimeout(timer);
  }

  #mark(taskId: string): void {
    this.#dirty.add(taskId);
    this.#schedule();
  }

  #queue(job: () => void): void {
    this.#jobs.push(job);
    this.#schedule();
  }

  #later(job: () => void): void {
    if (this.#stopped) return;
    const timer = setTimeout(() => {
      this.#timers.delete(timer);
      this.#queue(job);
    }, SETTLES_MS);
    timer.unref();
    this.#timers.add(timer);
  }

  #schedule(): void {
    if (this.#stopped || this.#flushing !== undefined) return;
    this.#flushing = setTimeout(
      guarded("Could not post to the Feed.", () => this.#flush()),
      FLUSH_MS,
    );
    this.#flushing.unref();
  }

  #flush(): void {
    this.#flushing = undefined;
    const taskIds = [...this.#dirty];
    const jobs = this.#jobs.splice(0);
    this.#dirty.clear();
    this.#store.feed.batch(() => {
      for (const taskId of taskIds) this.#task(taskId, false);
      for (const job of jobs) job();
    });
  }

  #heard(event: SessionEvent): void {
    if (isRequest(event)) {
      this.#later(() => this.#askIfWaiting(event));
      return;
    }
    if (!event.type.endsWith(".resolved") || !("requestId" in event.payload)) return;
    const key = askKey(event.sessionId, event.payload.requestId);
    this.#queue(() => {
      const post = this.#store.feed.byKey(key);
      if (post?.state === "open") this.#answered(post);
    });
  }

  #askIfWaiting(event: UserRequestEvent): void {
    const { sessionId } = event;
    const { requestId } = event.payload;
    const waiting = this.#store
      .listPendingRequests()
      .requests.some(
        (pending) =>
          pending.event.sessionId === sessionId && pending.event.payload.requestId === requestId,
      );
    if (waiting) this.#ask(event);
  }

  #ask(event: UserRequestEvent): void {
    // An approval waits in Needs you and is gone in a moment; as a post it only buries results.
    if (event.type === "permission.requested") return;
    const session = this.#store.getSession(event.sessionId);
    const task = session === undefined ? undefined : this.#store.getTask(session.taskId);
    if (session === undefined || task === undefined) return;
    const agent = this.#store.getAgent(session.agentId);
    const name = agent === undefined ? "An agent" : shownName(agent);
    const want =
      event.type === "retry.requested" ? "stopped after an error" : (wantOf(event) ?? "needs you");
    this.#store.feed.create(
      {
        kind: "needs-you",
        by: { kind: "agent", agentId: session.agentId },
        title: clip(`${name} ${want}`, FEED_TITLE_CHARS),
        body: taskName(task),
        taskId: task.id,
        sessionId: session.id,
        requestId: event.payload.requestId,
        ...this.#department(task, session.agentId),
        state: "open",
      },
      { key: askKey(session.id, event.payload.requestId) },
    );
  }

  // Answered, the ask no longer stands for its request, so its key is free (D-138): a CLI that
  // numbers requests per run may use the same id again.
  // It keeps what was asked and what the user answered (D-148).
  #answered(post: FeedPost): void {
    const exchange =
      post.sessionId === undefined || post.requestId === undefined
        ? undefined
        : this.#store.answered.exchangeOf(post.sessionId, post.requestId);
    const draft = { ...draftOf(post), state: "answered" as const };
    this.#store.feed.update(post, exchange === undefined ? draft : { ...draft, exchange }, {
      key: null,
    });
  }

  // `settled`: an end seen again after a pause, so a lead's gap between turns is not an end.
  #task(taskId: string, settled: boolean): void {
    const task = this.#store.getTask(taskId);
    if (task === undefined || task.parentTaskId !== undefined) return;
    if (task.origin?.kind === "check") return;
    const sessions = this.#store.listSessions(taskId);
    const top = topSession(task, sessions);
    if (top === undefined) return;
    const living = this.#store.feed.byKey(taskKey(taskId));
    const status = statusOf(this.#store, task);
    if (task.paused === undefined && AT_WORK.has(status)) {
      if (living !== undefined) this.#living(task, top, living);
      else this.#living(task, top, undefined, this.#store.feed.endedCard(taskId));
      return;
    }
    // Once a turn: a reply that continues the task in the same session ends again later.
    const told = `${taskId}/${top.id}/${this.#store.latestTurn(top.id)?.at ?? ""}`;
    if (living === undefined) {
      if (this.#told.has(told)) return;
      // A task finished while Office Town was closed was never at work here: nothing to tell.
      if (Date.parse(top.createdAt) < this.#startedAt) return;
    }
    if (!settled) {
      this.#later(() => this.#task(taskId, true));
      return;
    }
    this.#told.add(told);
    // A follow-up that ended before it was seen at work goes on the task's card all the same.
    const earlier = living === undefined ? this.#store.feed.endedCard(taskId) : undefined;
    const card = living ?? earlier;
    const count = earlier === undefined ? living?.count : (earlier.count ?? 1) + 1;
    // A card with progress updates, or an earlier result, is never removed by the app (D-141).
    const stays = card?.updates !== undefined || count !== undefined;
    const ended = this.#ended(task, top, status, stays, count);
    if (ended === undefined) {
      if (living !== undefined) this.#store.feed.remove(living.id);
      return;
    }
    if (ended === "quiet") {
      if (living !== undefined) this.#store.feed.remove(living.id);
      this.#quietRun(task);
      return;
    }
    if (card === undefined) this.#store.feed.create(ended);
    else this.#store.feed.update(card, ended, { key: null, rise: true });
    if (ended.kind === "result") suggestRepeat(this.#store, task);
  }

  // `earlier`: the task's finished card, which a follow-up takes up again, so a task is one card
  // however many times it is continued. `count` is how many rounds of work the card has told.
  #living(
    task: TaskRecord,
    top: SessionRecord,
    living: FeedPost | undefined,
    earlier?: FeedPost,
  ): void {
    const count = earlier === undefined ? living?.count : (earlier.count ?? 1) + 1;
    const draft: PostDraft = {
      kind: "living",
      by: { kind: "agent", agentId: top.agentId },
      title: taskName(task),
      taskId: task.id,
      sessionId: top.id,
      ...this.#department(task, top.agentId),
      state: "open",
      ...(living?.note === undefined ? {} : { note: living.note }),
      ...(count === undefined ? {} : { count }),
    };
    if (earlier !== undefined) {
      this.#store.feed.update(earlier, draft, { key: taskKey(task.id), rise: true });
    } else if (living === undefined) this.#store.feed.create(draft, { key: taskKey(task.id) });
    else this.#store.feed.update(living, draft);
  }

  // What a task that stopped working says: its result, why it stopped, or nothing for a stop the
  // user made. A card that must stay says something in every case.
  #ended(
    task: TaskRecord,
    top: SessionRecord,
    status: string,
    stays: boolean,
    count: number | undefined,
  ): PostDraft | "quiet" | undefined {
    const base = {
      ...(count === undefined ? {} : { count }),
      by: { kind: "agent", agentId: top.agentId } as FeedAuthor,
      title: taskName(task),
      taskId: task.id,
      sessionId: top.id,
      ...this.#department(task, top.agentId),
      state: "ended" as const,
    };
    if (task.paused !== undefined) {
      const { paused } = task;
      const percent = Math.round(paused.usedFraction * 100);
      const account = accountTitle(this.#store, paused.accountId);
      return {
        ...base,
        kind: "stopped",
        stopped: "usage",
        body: `Work paused: your usage is running out. It stopped at ${percent}% of ${account}'s ${paused.window} limit.`,
      };
    }
    if (status === "failed") return { ...base, kind: "stopped", stopped: "failed" };
    if (status === "stopped") {
      if (top.status === "interrupted") {
        return {
          ...base,
          kind: "stopped",
          stopped: "closed",
          body: "Stopped when Office Town closed.",
        };
      }
      return stays
        ? { ...base, kind: "stopped", stopped: "you", body: "You stopped it." }
        : undefined;
    }
    const result = resultOf(this.#store, task);
    const origin = task.origin;
    if (origin?.kind === "automation") {
      if (!stays && this.#store.automations.getRun(origin.runId)?.quiet === true) return "quiet";
      const excerpt = excerptOf(result);
      return {
        ...base,
        kind: "automation",
        by: { kind: "automation", automationId: origin.automationId, name: origin.name },
        title: headlineOf(result) ?? `${origin.name}, run ${origin.run}`,
        ...(excerpt === undefined ? {} : { body: excerpt }),
      };
    }
    const excerpt = excerptOf(result);
    return { ...base, kind: "result", ...(excerpt === undefined ? {} : { body: excerpt }) };
  }

  // A run with nothing new is one line a day per automation (D-131).
  #quietRun(task: TaskRecord): void {
    const origin = task.origin;
    if (origin?.kind !== "automation") return;
    const day = new Date().toISOString().slice(0, 10);
    this.#fold(`quiet:${origin.automationId}:${day}`, 24 * 60 * 60_000, (count) => ({
      kind: "automation",
      by: { kind: "automation", automationId: origin.automationId, name: origin.name },
      title: count === 1 ? "Found nothing new" : `Found nothing new ${count} times today`,
      state: "ended",
      ...(count === 1 ? {} : { count }),
    }));
  }

  #piece(piece: PlanPiece): void {
    if (piece.status !== "done") return;
    if (piece.endedAt === undefined || Date.parse(piece.endedAt) < this.#startedAt) return;
    if (!this.#store.feed.tellOnce(`piece:${piece.id}`)) return;
    const goal = this.#store.getTask(piece.taskId);
    if (goal === undefined) return;
    const top = topSession(goal, this.#store.listSessions(goal.id));
    const department =
      piece.departmentId === undefined ? undefined : this.#store.getDepartment(piece.departmentId);
    const who = department?.name ?? "A department";
    const goalName = taskName(goal);
    this.#fold(`parts:${goal.id}:${piece.departmentId ?? ""}`, FOLD_MS, (count) => ({
      kind: "milestone",
      by: top === undefined ? { kind: "app" } : { kind: "agent", agentId: top.agentId },
      title: clip(
        count === 1
          ? `${who} finished "${piece.title}" for "${goalName}"`
          : `${who} finished ${count} parts of "${goalName}"`,
        FEED_TITLE_CHARS,
      ),
      taskId: goal.id,
      ...(piece.departmentId === undefined ? {} : { departmentId: piece.departmentId }),
      state: "ended",
      ...(count === 1 ? {} : { count }),
    }));
  }

  #milestone(milestone: MilestoneRecord): void {
    // Once ever, so an edit to a met milestone after a restart is not a second "met".
    if (milestone.status !== "met" || !this.#store.feed.tellOnce(`milestone:${milestone.id}`)) {
      return;
    }
    const task = this.#store.getTask(milestone.taskId);
    if (task === undefined) return;
    const owner = task.parentTaskId === undefined ? task : this.#store.getTask(task.parentTaskId);
    if (owner === undefined) return;
    const agentId =
      milestone.reportedBy ?? topSession(task, this.#store.listSessions(task.id))?.agentId;
    this.#fold(`milestones:${owner.id}`, FOLD_MS, (count) => ({
      kind: "milestone",
      by: agentId === undefined ? { kind: "app" } : { kind: "agent", agentId },
      title: clip(
        count === 1
          ? `Milestone met: ${milestone.outcome}`
          : `${count} milestones met in "${taskName(owner)}"`,
        FEED_TITLE_CHARS,
      ),
      taskId: owner.id,
      ...this.#department(task, agentId),
      state: "ended",
      ...(count === 1 ? {} : { count }),
    }));
  }

  // One post for repeats close together: the first is written, later ones raise its count.
  #fold(foldKey: string, within: number, draftFor: (count: number) => PostDraft): void {
    const latest = this.#store.feed.latestFold(foldKey, Date.now() - within);
    if (latest === undefined) {
      this.#store.feed.create(draftFor(1), { foldKey });
      return;
    }
    this.#store.feed.update(latest, draftFor((latest.count ?? 1) + 1), { rise: true });
  }

  #department(task: TaskRecord, agentId: string | undefined): { departmentId?: string } {
    const departmentId =
      task.departmentId ??
      (agentId === undefined ? undefined : this.#store.getAgent(agentId)?.departmentId);
    return departmentId === undefined ? {} : { departmentId };
  }
}
