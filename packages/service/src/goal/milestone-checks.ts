import {
  awaitsUser,
  CHECK_ROUNDS,
  type CheckRecord,
  type MilestoneCheck,
  type MilestoneRecord,
} from "@office-town/contract";
import { progressNudge } from "../feed/progress.ts";
import type { Message } from "../registry/session-registry.ts";
import type { Checks } from "../team/checks.ts";
import { isOpen, latestSession, tellOwner } from "../team/lead.ts";
import type { TeamContext } from "../team/members.ts";
import { startOver } from "../team/start-over.ts";
import { AUTO_ANSWER, putQuestion } from "../tools/ask-user.ts";
import { dropChecks, milestoneMap, milestonesOn, ownsGoal } from "./record.ts";

// Checkers at work at once, across every task: each builds and runs a copy of a project.
const AT_ONCE = 3;

const ONCE_MORE = "Try once more";
const CHECK_AGAIN = "Check it again";
const AS_IS = "Accept it as it is";
const GO_ON = "Go on";

interface Request {
  milestoneId: string;
  how: string;
  // Tried again by itself once, when the checker could not finish.
  again?: true;
}

type CheckOrigin = Extract<NonNullable<Message["origin"]>, { kind: "check" }>;

const problemLines = (checks: readonly MilestoneCheck[]) =>
  checks
    .filter((check) => check.outcome !== "pass")
    .map((check) => `- ${check.text}\n  ${check.note ?? "No result."}`)
    .join("\n");

// Has another agent try each milestone its owner says is done, and acts on what it found (D-95).
export class MilestoneChecks {
  readonly #context: TeamContext;
  readonly #checks: Checks;
  #line: Request[] = [];
  // By milestone; the check is known once its checker started.
  readonly #under = new Map<string, Request & { check?: CheckRecord }>();
  // The question last put to the user about each milestone; undefined while it is being put.
  readonly #asked = new Map<string, string | undefined>();

  constructor(context: TeamContext, checks: Checks) {
    this.#context = context;
    this.#checks = checks;
    context.store.subscribe((change) => {
      if (change.type === "check") this.#follow(change.check);
      if (change.type === "milestone.removed") this.#cancel(change.milestoneId);
      if (change.type === "milestone" && !change.milestone.checking) {
        this.#cancel(change.milestone.id);
      }
    });
    context.registry.subscribe(({ event }) => {
      if (event.type === "session.started") this.#onStart(event.sessionId);
      if (event.type === "session.ended" && event.payload.reason === "stopped") {
        this.#onStopped(event.sessionId);
      }
    });
  }

  // The user stopped the agent waiting for a check, so no result may start it again.
  #onStopped(sessionId: string): void {
    const { store } = this.#context;
    const session = store.getSession(sessionId);
    if (session !== undefined && ownsGoal(store, session)) dropChecks(store, session.taskId);
  }

  // What a restart, a pause or a stop cut off: a check is asked for again by the agent, and a
  // question, which went with its session, is put again.
  #onStart(sessionId: string): void {
    const { store, registry } = this.#context;
    const session = store.getSession(sessionId);
    if (session === undefined || !ownsGoal(store, session)) return;
    if (!milestonesOn(store, session.taskId)) return;
    const all = store.listMilestones(session.taskId).filter((one) => !this.#isAsked(one.id));
    const cut = all.filter((one) => one.cutOff);
    for (const { id } of cut) store.updateMilestone(id, { cutOff: undefined });
    if (cut.length > 0) {
      registry
        .tell(sessionId, {
          text: `The check of ${cut.map((one) => one.key).join(", ")} was cut off before it finished. Once it is ready, call check_milestone for it again.`,
          origin: { kind: "notice", summary: "A milestone's check was cut off" },
        })
        .catch((error: unknown) => {
          console.error("Could not tell an agent that a check was cut off.", error);
        });
    }
    for (const milestone of all.filter(awaitsUser)) {
      this.#askToDecide(milestone).catch((error: unknown) => {
        console.error("Could not ask about a milestone again.", error);
      });
    }
  }

  #isAsked(milestoneId: string): boolean {
    if (!this.#asked.has(milestoneId)) return false;
    const requestId = this.#asked.get(milestoneId);
    if (requestId === undefined) return true;
    return this.#context.store
      .listPendingRequests()
      .requests.some(({ event }) => event.payload.requestId === requestId);
  }

  request(milestone: MilestoneRecord, how: string): void {
    this.#context.store.updateMilestone(milestone.id, { checking: true });
    this.#line.push({ milestoneId: milestone.id, how });
    this.#next();
  }

  // Changed or removed by the user, or its team was stopped: what the checker finds no longer counts.
  #cancel(milestoneId: string): void {
    this.#line = this.#line.filter((one) => one.milestoneId !== milestoneId);
    const under = this.#under.get(milestoneId);
    if (under === undefined) return;
    this.#under.delete(milestoneId);
    if (under.check !== undefined) this.#stop(under.check);
    this.#next();
  }

  #stop({ checkerSessionId }: CheckRecord): void {
    const { registry } = this.#context;
    if (!registry.isRunning(checkerSessionId)) return;
    registry.stop(checkerSessionId, true).catch((error: unknown) => {
      console.error("Could not stop a checker.", error);
    });
  }

  #next(): void {
    while (this.#under.size < AT_ONCE) {
      const request = this.#line.shift();
      if (request === undefined) return;
      this.#under.set(request.milestoneId, request);
      this.#start(request).catch((error: unknown) => {
        console.error("Could not start a checker.", error);
        if (this.#under.get(request.milestoneId) !== request) return;
        this.#end(request, undefined);
      });
    }
  }

  async #start(request: Request): Promise<void> {
    const milestone = this.#context.store.getMilestone(request.milestoneId);
    // Its task was deleted while it was in line.
    if (milestone === undefined) {
      this.#cancel(request.milestoneId);
      return;
    }
    const check = await this.#checks.startMilestone(milestone, request.how);
    if (this.#under.get(request.milestoneId) !== request) {
      this.#stop(check);
      return;
    }
    this.#under.set(request.milestoneId, { ...request, check });
    // One that ended before its record was returned was not heard above.
    if (check.status !== "running") this.#follow(check);
  }

  #follow(check: CheckRecord): void {
    if (check.milestoneId === undefined || check.status === "running") return;
    const under = this.#under.get(check.milestoneId);
    if (under?.check?.id !== check.id) return;
    this.#end(under, check);
  }

  #end(request: Request, check: CheckRecord | undefined): void {
    this.#under.delete(request.milestoneId);
    const settled = this.#settle(request, check);
    settled.catch((error: unknown) => {
      console.error("Could not act on a milestone's check.", error);
      this.#cutOff(request.milestoneId);
    });
    this.#next();
  }

  #clear(milestoneId: string): void {
    const { store } = this.#context;
    if (store.getMilestone(milestoneId)?.checking) {
      store.updateMilestone(milestoneId, { checking: undefined });
    }
  }

  #cutOff(milestoneId: string): void {
    const { store } = this.#context;
    if (store.getMilestone(milestoneId) !== undefined) {
      store.updateMilestone(milestoneId, { checking: undefined, cutOff: true });
    }
  }

  async #settle(request: Request, check: CheckRecord | undefined): Promise<void> {
    const { store } = this.#context;
    const milestone = store.getMilestone(request.milestoneId);
    const task = milestone === undefined ? undefined : store.getTask(milestone.taskId);
    if (milestone === undefined || task === undefined) return;
    if (task.paused !== undefined) {
      this.#cutOff(milestone.id);
      return;
    }
    if (check?.status !== "done") {
      if (check?.status !== "stopped" && request.again === undefined) {
        this.#line.push({ ...request, again: true });
        return;
      }
      await this.#askAboutCheck(milestone, request.how, "The checker could not finish.");
      return;
    }
    const found = foundBy(check);
    if (found.some((one) => one.outcome === "fail")) await this.#failed(milestone, check, found);
    else if (found.some((one) => one.outcome === "not_run")) {
      store.updateMilestone(milestone.id, { checks: found, reportedBy: check.checkerAgentId });
      await this.#askAboutCheck(
        milestone,
        request.how,
        `Not everything could be tried:\n${problemLines(found)}`,
      );
    } else await this.#passed(milestone, check, found);
  }

  // Told while it still counts as being checked, so the task never reads finished in between.
  async #tell(milestone: MilestoneRecord, message: Message): Promise<void> {
    await this.#tellOwner(milestone.taskId, message);
    this.#clear(milestone.id);
  }

  #tellOwner(taskId: string, message: Message): Promise<boolean> {
    return tellOwner(this.#context, taskId, message, (session) =>
      startOver(this.#context, session, message),
    );
  }

  #ownerSession(taskId: string) {
    const { store } = this.#context;
    const owner = store.getTask(taskId)?.leadAgentId ?? store.listSessions(taskId)[0]?.agentId;
    return owner === undefined ? undefined : latestSession(this.#context, taskId, owner);
  }

  async #passed(
    milestone: MilestoneRecord,
    check: CheckRecord,
    found: MilestoneCheck[],
  ): Promise<void> {
    const { store } = this.#context;
    // Reached only once the user says so, when they asked to try it.
    const passed = store.updateMilestone(milestone.id, {
      status: milestone.waitForUser ? "not_started" : "met",
      checks: found.filter((one) => milestone.checks.some(({ text }) => text === one.text)),
      reportedBy: check.checkerAgentId,
      proof: undefined,
      ...(milestone.waitForUser ? { rounds: 0 } : {}),
    });
    const noticed =
      check.notes === undefined
        ? ""
        : `\n\nThe checker also noticed, outside its checks:\n${check.notes.map((note) => `- ${note}`).join("\n")}`;
    if (milestone.waitForUser) {
      await this.#askToTry(passed, noticed);
      return;
    }
    await this.#tell(milestone, {
      text: this.#reached(milestone, noticed),
      origin: originOf(milestone, check, "reached", found),
    });
  }

  #reached({ key, taskId }: MilestoneRecord, noticed: string): string {
    return `${key} passed every check, so it is reached.${noticed}\n\n${this.#whatNext(taskId)}${progressNudge(this.#context.store, taskId)}`;
  }

  async #askToDecide(milestone: MilestoneRecord): Promise<void> {
    if (milestone.rounds >= CHECK_ROUNDS) await this.#askAfterFailing(milestone);
    else await this.#askToTry(milestone, "");
  }

  async #askToTry(milestone: MilestoneRecord, noticed: string): Promise<void> {
    const { store } = this.#context;
    const { id, key, taskId } = milestone;
    await this.#ask(
      milestone,
      {
        text: `"${milestone.outcome}" passed every check. Try it before the work goes on.`,
        options: [{ label: GO_ON }],
      },
      (answer) => {
        const now = store.getMilestone(id);
        // Changed by the user while they were asked: what passed no longer counts.
        const checks = now?.checks ?? [];
        const stands = checks.length > 0 && checks.every(({ outcome }) => outcome === "pass");
        if (answer === GO_ON || answer === AUTO_ANSWER) {
          if (!stands) return `${key} has changed since its check.\n\n${this.#whatNext(taskId)}`;
          store.updateMilestone(id, { status: "met" });
          return this.#reached(milestone, noticed);
        }
        if (now !== undefined) {
          store.updateMilestone(id, {
            status: "not_met",
            checks: now.checks.map(({ text }) => ({ text })),
          });
        }
        return `${key} passed every check, but the user tried it and says: ${answer}\nDo what they say. If no check covers it, add one with set_milestones. Then call check_milestone again.\n\n${this.#whatNext(taskId)}`;
      },
    );
  }

  // The request comes along each time, so the work stays on what was asked however long it runs.
  #whatNext(taskId: string): string {
    const { store } = this.#context;
    const open = store.listMilestones(taskId).filter((one) => one.status !== "met");
    const request = `The user's request:\n${store.getTask(taskId)?.prompt ?? ""}`;
    if (open.length === 0) {
      return `Every milestone is reached. Finish up and give your final message.\n\n${request}`;
    }
    return `${request}\n\nThe plan:\n${milestoneMap(store, taskId)}\n\nGo on with ${open[0]?.key}. First see whether what you learned changes what is left; if so, call set_milestones.`;
  }

  async #failed(
    milestone: MilestoneRecord,
    check: CheckRecord,
    found: MilestoneCheck[],
  ): Promise<void> {
    const { store } = this.#context;
    const rounds = milestone.rounds + 1;
    const failed = store.updateMilestone(milestone.id, {
      status: "not_met",
      checks: found,
      proof: undefined,
      rounds,
      reportedBy: check.checkerAgentId,
    });
    if (rounds < CHECK_ROUNDS) {
      await this.#tell(milestone, {
        text: `${milestone.key} did not pass its check:\n${problemLines(found)}\n\nFix what failed, or hand it to the worker who built it, then call check_milestone again.`,
        origin: originOf(milestone, check, "back", found),
      });
      return;
    }
    await this.#askAfterFailing(failed);
  }

  async #askAfterFailing(milestone: MilestoneRecord): Promise<void> {
    const { store } = this.#context;
    const { rounds } = milestone;
    const problems = problemLines(milestone.checks);
    await this.#ask(
      milestone,
      {
        text: `"${milestone.outcome}" did not pass its check ${rounds === 2 ? "twice" : `${rounds} times`}.\n\n${problems}`,
        options: [{ label: ONCE_MORE }, { label: AS_IS }],
      },
      (answer) => {
        if (answer === AS_IS) return this.#accept(milestone);
        if (answer === AUTO_ANSWER) return this.#leave(milestone);
        // The next failure comes back to the user.
        if (store.getMilestone(milestone.id) !== undefined) {
          store.updateMilestone(milestone.id, { rounds: CHECK_ROUNDS - 1 });
        }
        const said =
          answer === ONCE_MORE
            ? "The user wants one more try."
            : `The user says: ${answer}\nDo what they say.`;
        return `${milestone.key} did not pass its check:\n${problems}\n\n${said} Call check_milestone once it is ready.`;
      },
    );
  }

  async #askAboutCheck(milestone: MilestoneRecord, how: string, why: string): Promise<void> {
    const { store } = this.#context;
    await this.#ask(
      milestone,
      {
        text: `"${milestone.outcome}" could not be checked.\n\n${why}`,
        options: [{ label: CHECK_AGAIN }, { label: AS_IS }],
      },
      (answer) => {
        if (answer === AS_IS) return this.#accept(milestone);
        if (answer === AUTO_ANSWER) return this.#leave(milestone);
        const now = store.getMilestone(milestone.id);
        if (now !== undefined) store.updateMilestone(milestone.id, { cutOff: undefined });
        if (answer === CHECK_AGAIN && now !== undefined && now.status !== "met") {
          this.request(now, how);
          return `${milestone.key} is being checked again. End your turn; the result reaches you as a message.`;
        }
        return `${milestone.key} could not be checked. ${why}\n\nThe user says: ${answer}\nDo what they say.`;
      },
    );
    // If the question is lost with its session, the agent asks for the check again.
    this.#cutOff(milestone.id);
  }

  #accept(milestone: MilestoneRecord): string {
    const { store } = this.#context;
    if (store.getMilestone(milestone.id) !== undefined) {
      store.updateMilestone(milestone.id, {
        status: "met",
        cutOff: undefined,
        proof: "You accepted it as it is.",
        reportedBy: "user",
      });
    }
    return `The user accepts ${milestone.key} as it is.\n\n${this.#whatNext(milestone.taskId)}`;
  }

  // No one is there to ask on an automation's Auto run (D-126).
  #leave(milestone: MilestoneRecord): string {
    const { store } = this.#context;
    if (store.getMilestone(milestone.id) !== undefined) {
      store.updateMilestone(milestone.id, {
        status: "not_met",
        cutOff: undefined,
        rounds: CHECK_ROUNDS,
        proof: "No one could be asked in this run.",
      });
    }
    return `${milestone.key} stays not reached, and no one can be asked in this run. Go on with the rest of the plan where you can, and say in your final message what is missing and why.`;
  }

  // The question lives in the owner's session, which may have been closed for being idle.
  async #ask(
    milestone: MilestoneRecord,
    question: { text: string; options: { label: string }[] },
    reply: (answer: string) => string,
  ): Promise<void> {
    const { registry } = this.#context;
    const { id, key, taskId } = milestone;
    this.#asked.set(id, undefined);
    try {
      let session = this.#ownerSession(taskId);
      if (session !== undefined && !isOpen(session)) {
        await this.#tellOwner(taskId, {
          text: `The user is asked about ${key}. End your turn; their answer reaches you as a message.`,
          origin: { kind: "notice", summary: "You are asked about a milestone" },
        });
        session = this.#ownerSession(taskId);
      }
      if (session !== undefined && isOpen(session)) {
        const asked = { ...question, multiSelect: false };
        const requestId = putQuestion(registry, session.id, asked, (selected) =>
          reply(selected.includes(AUTO_ANSWER) ? AUTO_ANSWER : selected.join(", ")),
        );
        this.#asked.set(id, requestId);
      }
    } finally {
      // Not put, so it is asked once the agent is started again.
      if (this.#asked.get(id) === undefined) this.#asked.delete(id);
    }
    this.#clear(id);
  }
}

function foundBy({ items, results = [] }: CheckRecord): MilestoneCheck[] {
  return items.map((item) => {
    const result = results.find((one) => one.id === item.id);
    if (result === undefined) return { text: item.check, outcome: "not_run" };
    const how =
      result.outcome === "fail" ? `${result.got}\n  To see it: ${result.steps}` : result.evidence;
    return { text: item.check, outcome: result.outcome, note: how };
  });
}

const originOf = (
  milestone: MilestoneRecord,
  check: CheckRecord,
  outcome: CheckOrigin["outcome"],
  checks: MilestoneCheck[],
): CheckOrigin => ({
  kind: "check",
  milestoneId: milestone.id,
  title: milestone.outcome,
  outcome,
  checkerId: check.checkerAgentId,
  checks,
});
