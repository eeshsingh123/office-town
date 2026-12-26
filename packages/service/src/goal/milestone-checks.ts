import {
  CHECK_ROUNDS,
  type CheckRecord,
  type MilestoneCheck,
  type MilestoneRecord,
} from "@office-town/contract";
import { progressNudge } from "../feed/progress.ts";
import type { Message } from "../registry/session-registry.ts";
import type { Checks } from "../team/checks.ts";
import { deliver } from "../team/direct-message.ts";
import { isOpen, latestSession } from "../team/lead.ts";
import type { TeamContext } from "../team/members.ts";
import { AUTO_ANSWER, putQuestion } from "../tools/ask-user.ts";
import { milestoneMap } from "./record.ts";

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
    if (milestone === undefined) return;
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
      this.#clear(request.milestoneId);
    });
    this.#next();
  }

  #clear(milestoneId: string): void {
    const { store } = this.#context;
    if (store.getMilestone(milestoneId)?.checking) {
      store.updateMilestone(milestoneId, { checking: undefined });
    }
  }

  async #settle(request: Request, check: CheckRecord | undefined): Promise<void> {
    const { store } = this.#context;
    const milestone = store.getMilestone(request.milestoneId);
    const task = milestone === undefined ? undefined : store.getTask(milestone.taskId);
    if (milestone === undefined || task === undefined) return;
    if (task.paused !== undefined) {
      this.#clear(milestone.id);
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
    const session = this.#ownerSession(milestone.taskId);
    if (session !== undefined) await deliver(this.#context, session, message);
    this.#clear(milestone.id);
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
    store.updateMilestone(milestone.id, {
      status: "met",
      checks: found.filter((one) => milestone.checks.some(({ text }) => text === one.text)),
      reportedBy: check.checkerAgentId,
      proof: undefined,
    });
    const noticed =
      check.notes === undefined
        ? ""
        : `\n\nThe checker also noticed, outside its checks:\n${check.notes.map((note) => `- ${note}`).join("\n")}`;
    const text = `${milestone.key} passed every check, so it is reached.${noticed}\n\n${this.#whatNext(milestone.taskId)}${progressNudge(store, milestone.taskId)}`;
    if (milestone.waitForUser) {
      await this.#ask(
        milestone,
        {
          text: `"${milestone.outcome}" is reached. Try it before the work goes on.`,
          options: [{ label: GO_ON }],
        },
        (answer) =>
          answer === GO_ON || answer === AUTO_ANSWER
            ? text
            : `${milestone.key} passed every check. The user tried it and says: ${answer}\nDo what they say before you go on.\n\n${this.#whatNext(milestone.taskId)}`,
      );
      return;
    }
    await this.#tell(milestone, { text, origin: originOf(milestone, check, "reached", found) });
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
    store.updateMilestone(milestone.id, {
      status: "not_met",
      checks: found,
      rounds,
      reportedBy: check.checkerAgentId,
    });
    const problems = problemLines(found);
    if (rounds < CHECK_ROUNDS) {
      await this.#tell(milestone, {
        text: `${milestone.key} did not pass its check:\n${problems}\n\nFix what failed, or hand it to the worker who built it, then call check_milestone again.`,
        origin: originOf(milestone, check, "back", found),
      });
      return;
    }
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
    await this.#ask(
      milestone,
      {
        text: `"${milestone.outcome}" could not be checked.\n\n${why}`,
        options: [{ label: CHECK_AGAIN }, { label: AS_IS }],
      },
      (answer) => {
        if (answer === AS_IS) return this.#accept(milestone);
        if (answer === AUTO_ANSWER) return this.#leave(milestone);
        const now = this.#context.store.getMilestone(milestone.id);
        if (answer === CHECK_AGAIN && now !== undefined && now.status !== "met") {
          this.request(now, how);
          return `${milestone.key} is being checked again. End your turn; the result reaches you as a message.`;
        }
        return `${milestone.key} could not be checked. ${why}\n\nThe user says: ${answer}\nDo what they say.`;
      },
    );
  }

  #accept(milestone: MilestoneRecord): string {
    const { store } = this.#context;
    if (store.getMilestone(milestone.id) !== undefined) {
      store.updateMilestone(milestone.id, {
        status: "met",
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
      store.updateMilestone(milestone.id, { status: "not_met", rounds: CHECK_ROUNDS });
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
    let session = this.#ownerSession(milestone.taskId);
    if (session !== undefined && !isOpen(session)) {
      await deliver(this.#context, session, {
        text: `The user is asked about ${milestone.key}. End your turn; their answer reaches you as a message.`,
        origin: { kind: "notice", summary: "You are asked about a milestone" },
      });
      session = this.#ownerSession(milestone.taskId);
    }
    if (session !== undefined && isOpen(session)) {
      putQuestion(registry, session.id, { ...question, multiSelect: false }, (selected) =>
        reply(selected.includes(AUTO_ANSWER) ? AUTO_ANSWER : selected.join(", ")),
      );
    }
    this.#clear(milestone.id);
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
