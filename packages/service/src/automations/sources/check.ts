import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import {
  type AutomationRecord,
  type AutomationTask,
  type CheckFindings,
  type CheckTrial,
  checkFindingsSchema,
  type EventSourceConfig,
  type NewAgent,
  type TaskRecord,
} from "@office-town/contract";
import { chiefOf } from "../../chief/chief.ts";
import { accountOf, waitOn } from "../../queue/admission.ts";
import { startSoloTask } from "../../task-start.ts";
import type { TeamContext } from "../../team/members.ts";
import { resultOf, statusOf } from "../../team/task-state.ts";
import { stopTeam } from "../../team/team-tasks.ts";
import { defineTool, ToolError } from "../../tools/tools.ts";
import { readerOf, workspaceOf } from "../run-task.ts";
import { type EventSource, lookEvery, MINUTE_MS, type SourceContext } from "./source.ts";

type CheckConfig = Extract<EventSourceConfig, { kind: "check" }>;
// What a check needs of its automation; Check now has no saved one yet.
type Checked = Pick<AutomationRecord, "id" | "name" | "task"> & {
  rules: Pick<AutomationRecord["rules"], "decisions">;
};

const FAILURES_TO_PAUSE = 3;
const START_GAP_MS = 1_000;
const OVER = new Set(["review", "done", "failed", "stopped"]);
// Check now looks further back, so there is something to show.
const TRIAL_DAYS = 7;
const TRIAL_MS = 5 * MINUTE_MS;
const WHY_CHARS = 400;
const TRIAL_PREFIX = "check-now-";

interface CheckState {
  lookedAt?: number;
  // The check at work, so one cut off by a close is cleared at the next start.
  openTaskId?: string;
  // The last check that never said what it found, kept so it can be opened.
  failedTaskId?: string;
  failures?: number;
}

interface OpenCheck {
  automationId: string;
  task: AutomationTask;
  startedAt: number;
  answered: boolean;
}

interface Trial {
  resolve: (findings: CheckFindings) => void;
  reject: (error: Error) => void;
}

const clock = (at: number) =>
  new Date(at).toLocaleString([], {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

// The check is done by whoever does the task, on its model and account, without its role's
// instructions, which are for the task and not the look.
function checkerOf(team: TeamContext, task: AutomationTask): NewAgent | undefined {
  if (task.kind === "assistant") return task.request.agent;
  const settings = readerOf(team.store, { task }) ?? chiefOf(team.store)?.settings;
  if (settings === undefined) return undefined;
  const { instructions: _, ...rest } = settings;
  return { settings: rest };
}

// A chief's check looks from Scratch: the chief has no workspace of its own.
function checkWorkspaceOf({ store }: TeamContext, task: AutomationTask) {
  return task.kind === "chief"
    ? store.listWorkspaces().find((workspace) => workspace.kind === "scratch")?.id
    : workspaceOf(store, { task });
}

// The check's usage counts for whoever does the work: a department's lead or the chief, since
// the check's own agent is removed with it.
function spenderOf({ store }: TeamContext, task: AutomationTask): string | undefined {
  if (task.kind === "department") {
    return store.getDepartment(task.request.team.departmentId)?.leadAgentId;
  }
  return task.kind === "chief" ? chiefOf(store)?.id : undefined;
}

function levelOf({ store }: TeamContext, task: AutomationTask) {
  const level =
    task.kind === "assistant"
      ? task.request.autonomy
      : task.kind === "department"
        ? (store.getDepartment(task.request.team.departmentId)?.autonomy ?? "supervised")
        : "supervised";
  // Event-triggered work never runs at No safety checks (D-118).
  return level === "bypass" ? "full" : level;
}

function briefOf(automation: Checked, config: CheckConfig, newer: string) {
  const where = config.app === undefined ? "Using your apps" : `In ${config.app.name}`;
  return [
    `This is a check for the automation "${automation.name}". ${where}, look for: ${config.look}`,
    "",
    `${newer} Only look: do not act on what you find, reply to anyone or change anything.`,
    "",
    "Then call report_found once: found false when nothing is new; otherwise found true with each " +
      "new thing as an item: a key that stays the same if you see it again (its id or link), a " +
      "short title (such as an email's subject), who it is from, when it arrived, and a text " +
      "with what someone acting on it needs. At most 50 items. Then stop.",
  ].join("\n");
}

// An agent check (D-128): a short task that looks in an app of whoever does the work, every so
// often, and says what is new with `report_found`. A check that answered is deleted, so only runs
// that found something stay in Tasks; one that never answered is kept to be opened. Check now is
// the same look once, before saving, and starts no run (D-144).
export class AgentChecks {
  readonly #team: TeamContext;
  readonly #open = new Map<string, OpenCheck>();
  readonly #contexts = new Map<string, SourceContext>();
  readonly #trials = new Map<string, Trial>();
  #starting: Promise<unknown> = Promise.resolve();

  constructor(team: TeamContext) {
    this.#team = team;
    team.store.subscribe((change) => {
      if (change.type === "task" && change.task.origin?.kind === "check") this.#follow(change.task);
    });
    // A Check now cut off by a close has no one waiting for it.
    for (const { taskId, automationId } of team.store.listCheckTasks()) {
      if (automationId.startsWith(TRIAL_PREFIX)) void this.#remove(taskId);
    }
  }

  source(): EventSource<"check"> {
    return {
      kind: "check",
      start: (config, context) => {
        const { id, lastLook } = context.automation;
        this.#contexts.set(id, context);
        this.#clearCutOff(context);
        // Check now's look counts as the first, so the next one is a gap later.
        const lookedAt =
          context.state<CheckState>()?.lookedAt ??
          (lastLook === undefined ? undefined : Date.parse(lastLook.at));
        const stop = lookEvery(
          config.everyMinutes * MINUTE_MS,
          lookedAt,
          () => this.#inTurn(() => this.#check(config, context)),
          (error, failures) => {
            if (failures === 1) {
              console.error(`Could not start the check of ${context.automation.name}.`, error);
            }
          },
        );
        return () => {
          stop();
          if (this.#contexts.get(id) === context) this.#contexts.delete(id);
        };
      },
    };
  }

  tool() {
    const { store } = this.#team;
    return defineTool({
      name: "report_found",
      description:
        "Say what an automation's check found: found false when nothing is new, or found true " +
        "with each new thing as an item. Call it once, at the end of the check.",
      input: checkFindingsSchema,
      offeredTo: (caller) => store.getTask(caller.taskId)?.origin?.kind === "check",
      call: (findings, caller) => {
        const origin = store.getTask(caller.taskId)?.origin;
        if (origin?.kind !== "check") throw new ToolError("Only an automation's check can report.");
        const open = this.#open.get(caller.taskId);
        if (open?.answered === true) throw new ToolError("This check has already reported.");
        if (open !== undefined) open.answered = true;
        const trial = this.#trials.get(caller.taskId);
        if (trial !== undefined) {
          trial.resolve(findings);
          return "Noted. Stop here.";
        }
        const context = this.#contexts.get(origin.automationId);
        if (context === undefined) return "Noted. The automation is off now, so stop here.";
        const now = Date.now();
        const found = findings.found
          ? context.seen(
              findings.items.map((item) => ({
                key: item.key,
                at: now,
                text: item.text,
                title: item.title,
                from: item.from,
              })),
            )
          : 0;
        context.looked(found);
        return found === 0 ? "Noted: nothing new. Stop here." : `Noted ${found} new. Stop here.`;
      },
    });
  }

  // Check now: one real look by whoever would do it, waiting for what it found (D-144).
  async trial(name: string, task: AutomationTask, config: CheckConfig): Promise<CheckTrial> {
    const automation: Checked = {
      id: `${TRIAL_PREFIX}${randomUUID()}`,
      name,
      task,
      rules: { decisions: "ask" },
    };
    const startedAt = Date.now();
    const answer = new Promise<CheckFindings>((resolve, reject) => {
      void this.#start(automation, config, `Count only what is from the last ${TRIAL_DAYS} days.`)
        .then((taskId) => {
          this.#trials.set(taskId, { resolve, reject });
          const timer = setTimeout(
            () => reject(new Error("The check took too long. Try again.")),
            TRIAL_MS,
          );
          timer.unref();
        })
        .catch(reject);
    });
    try {
      const findings = await answer;
      const at = new Date().toISOString();
      return {
        at,
        seconds: Math.round((Date.now() - startedAt) / 1000),
        items: (findings.found ? findings.items : []).map(({ when, ...item }) => {
          const arrived = when === undefined ? Number.NaN : Date.parse(when);
          return { ...item, at: Number.isNaN(arrived) ? at : new Date(arrived).toISOString() };
        }),
      };
    } finally {
      for (const [taskId, open] of this.#open) {
        if (open.automationId !== automation.id) continue;
        this.#open.delete(taskId);
        this.#trials.delete(taskId);
        void this.#remove(taskId, task);
      }
    }
  }

  // Check now on a saved watch that is on: its look happens at once.
  lookNow(automationId: string): boolean {
    const context = this.#contexts.get(automationId);
    const trigger = context?.automation.trigger;
    if (context === undefined || trigger?.kind !== "event" || trigger.source.kind !== "check") {
      return false;
    }
    const config = trigger.source;
    void this.#inTurn(() => this.#check(config, context)).catch((error: unknown) =>
      console.error(`Could not check ${context.automation.name} now.`, error),
    );
    return true;
  }

  // Checks due together, such as at launch, start one at a time, a second apart (D-92).
  #inTurn(start: () => Promise<void>): Promise<void> {
    const turn = this.#starting.then(start);
    this.#starting = turn
      .catch(() => undefined)
      .then(() => delay(START_GAP_MS, undefined, { ref: false }));
    return turn;
  }

  async #start(automation: Checked, config: CheckConfig, newer: string): Promise<string> {
    const { task } = automation;
    const agent = checkerOf(this.#team, task);
    const workspaceId = checkWorkspaceOf(this.#team, task);
    if (agent === undefined || workspaceId === undefined) {
      throw new Error("There is no one to do its check.");
    }
    const session = await startSoloTask(
      this.#team,
      {
        prompt: briefOf(automation, config, newer),
        agent,
        autonomy: levelOf(this.#team, task),
        workspaceId,
      },
      {
        kind: "check",
        automationId: automation.id,
        name: automation.name,
        ...(automation.rules.decisions === "auto" ? { auto: true as const } : {}),
      },
    );
    this.#team.store.setTaskTitle(session.taskId, `Check: ${automation.name}`);
    this.#open.set(session.taskId, {
      automationId: automation.id,
      task,
      startedAt: Date.now(),
      answered: false,
    });
    return session.taskId;
  }

  async #check(config: CheckConfig, context: SourceContext): Promise<void> {
    const { store } = this.#team;
    // Turned off or edited while it waited for its turn.
    if (this.#contexts.get(context.automation.id) !== context) return;
    // Read afresh: its last look changes after every check.
    const automation = store.automations.get(context.automation.id) ?? context.automation;
    const state = context.state<CheckState>() ?? {};
    const working = [...this.#open].find(([, open]) => open.automationId === automation.id);
    if (working !== undefined) {
      // A check that takes longer than its gap, such as one waiting on you, gives way.
      const [taskId, open] = working;
      if (Date.now() - open.startedAt >= config.everyMinutes * MINUTE_MS)
        await stopTeam(this.#team, taskId);
      return;
    }
    const agent = checkerOf(this.#team, automation.task);
    if (agent === undefined || checkWorkspaceOf(this.#team, automation.task) === undefined) {
      context.fail("There is no one to do its check.");
      return;
    }
    const settings = "settings" in agent ? agent.settings : undefined;
    const accountId = accountOf(store, settings);
    // No room on its account: this check is skipped, the next one tries again.
    if (waitOn(store, { accountId, verb: "checked", since: Date.now() }, undefined, 0)) {
      context.setState({ ...state, lookedAt: Date.now() });
      return;
    }
    const since =
      automation.lastLook === undefined ? undefined : Date.parse(automation.lastLook.at);
    const taskId = await this.#start(
      automation,
      config,
      since === undefined
        ? "Count only what is from the last day."
        : `Count only what is newer than ${clock(since)}.`,
    );
    context.setState({ ...state, lookedAt: Date.now(), openTaskId: taskId });
  }

  #follow(task: TaskRecord): void {
    const open = this.#open.get(task.id);
    if (open === undefined) return;
    if (task.state !== "ended" && !OVER.has(statusOf(this.#team.store, task))) return;
    this.#open.delete(task.id);
    const trial = this.#trials.get(task.id);
    if (trial !== undefined) {
      this.#trials.delete(task.id);
      if (!open.answered) trial.reject(new Error(this.#whyNot(task)));
      void this.#remove(task.id, open.task);
      return;
    }
    const context = this.#contexts.get(open.automationId);
    const state = context?.state<CheckState>() ?? {};
    if (open.answered) {
      context?.setState({ ...state, openTaskId: undefined, failures: 0 });
      void this.#remove(task.id, open.task);
      return;
    }
    const failures = (state.failures ?? 0) + 1;
    if (state.failedTaskId !== undefined) void this.#remove(state.failedTaskId);
    context?.setState({ ...state, openTaskId: undefined, failedTaskId: task.id, failures });
    if (failures >= FAILURES_TO_PAUSE) {
      context?.fail(`Its check failed ${FAILURES_TO_PAUSE} times in a row.`, "turn-on");
    }
  }

  // Check now that ended without an answer says why, in the agent's own first lines.
  #whyNot(task: TaskRecord): string {
    const said =
      resultOf(this.#team.store, task)
        .trim()
        .split(/\n\s*\n/)[0]
        ?.trim() ?? "";
    if (said === "") return "The check ended without saying what it found.";
    const short = said.length > WHY_CHARS ? `${said.slice(0, WHY_CHARS - 1)}…` : said;
    return `The check ended without an answer. It said: ${short}`;
  }

  // A check cut off by a close has nothing to resume: the next check looks again.
  #clearCutOff(context: SourceContext): void {
    const state = context.state<CheckState>();
    if (state?.openTaskId === undefined || this.#open.has(state.openTaskId)) return;
    const { openTaskId, ...rest } = state;
    context.setState(rest);
    void this.#remove(openTaskId);
  }

  async #remove(taskId: string, task?: AutomationTask): Promise<void> {
    const { store } = this.#team;
    const origin = store.getTask(taskId)?.origin;
    if (origin?.kind !== "check") return;
    const of = task ?? store.automations.get(origin.automationId)?.task;
    const agentId = of === undefined ? undefined : spenderOf(this.#team, of);
    try {
      await stopTeam(this.#team, taskId);
      await store.deleteTask(taskId, agentId === undefined ? {} : { agentId });
    } catch (error) {
      console.error("Could not remove a finished check.", error);
    }
  }
}
