import type {
  Attachment,
  DelegationRecord,
  EnvironmentSpec,
  SessionRecord,
  StartTeamTaskRequest,
  TaskOrigin,
  TaskRecord,
} from "@office-town/contract";
import { shownName } from "@office-town/contract";
import { listHarnesses } from "@office-town/harness";
import { createAgent } from "../agents/agents.ts";
import { instructionsFor } from "../agents/briefs.ts";
import { sessionOptionsFor } from "../agents/options.ts";
import { resolveAttachments } from "../attachments/attachments.ts";
import { pieceResult } from "../chief/briefs.ts";
import { isChiefTask } from "../chief/chief.ts";
import { departmentNameOf } from "../chief/piece-folders.ts";
import { briefMilestones } from "../goal/briefs.ts";
import { type Message, SessionNotRunningError } from "../registry/session-registry.ts";
import { RecordNotFoundError, type Store, type TaskPlacement } from "../store/store.ts";
import { foldersForTask, type TaskFolders } from "../task-folders.ts";
import { startFirstAgent } from "../task-start.ts";
import { type HarnessChoices, leadBrief, proposeTeamBrief } from "./briefs.ts";
import { removeSandboxesOf } from "./check-sandbox.ts";
import { removeHandovers } from "./handover-files.ts";
import { busyAgents, groupName, isOpen, latestSession } from "./lead.ts";
import {
  DepartmentBusyError,
  describeWorkers,
  rosterOf,
  type TeamContext,
  TeamError,
} from "./members.ts";
import { resultText } from "./results.ts";
import { resumeOrStartOver } from "./start-over.ts";
import { isRepository, removeWorktrees } from "./worktrees.ts";

const SHOWN_BRIEF = 120;

// Each harness that can list its models where the lead runs.
export async function harnessChoices(
  { readCatalog }: TeamContext,
  environment: EnvironmentSpec,
): Promise<HarnessChoices[]> {
  const harnesses = listHarnesses();
  const catalogs = await Promise.allSettled(
    harnesses.map((harness) => readCatalog(harness.harness, environment)),
  );
  return harnesses.flatMap((harness, index) => {
    const catalog = catalogs[index];
    return catalog?.status === "fulfilled" ? [{ harness, models: catalog.value.models }] : [];
  });
}

// The store shows a goal busy only once its agent has a session, so a claim covers the start before.
const claims = new Map<string, { taskId: string | undefined; holders: number }>();

function claimedByOther(id: string, taskId: string | undefined): boolean {
  const claim = claims.get(id);
  return claim !== undefined && (claim.taskId === undefined || claim.taskId !== taskId);
}

export function isClaimed(id: string): boolean {
  return claims.has(id);
}

function hold(ids: string[], taskId: string | undefined): () => void {
  for (const id of ids) {
    const claim = claims.get(id) ?? { taskId, holders: 0 };
    claims.set(id, { ...claim, holders: claim.holders + 1 });
  }
  return () => {
    for (const id of ids) {
      const claim = claims.get(id);
      if (claim === undefined) continue;
      if (claim.holders > 1) claims.set(id, { ...claim, holders: claim.holders - 1 });
      else claims.delete(id);
    }
  };
}

const chiefOf = (store: Store, taskId: string | undefined): string | undefined => {
  const leadId = taskId === undefined ? undefined : store.getTask(taskId)?.leadAgentId;
  return leadId !== undefined && leadId === store.readSettings().chiefAgentId ? leadId : undefined;
};

// What holds a start back, by name, or undefined when it can start: one goal per department
// (D-41), and an ended chief goal taken up again only while no other runs (D-49). A person's start
// and the admission queue read the same check (D-121).
export function busyName(
  store: Store,
  departmentId: string | undefined,
  taskId: string | undefined,
): string | undefined {
  const chiefId = chiefOf(store, taskId);
  if (chiefId !== undefined) {
    const open = store.openTaskOfLead(chiefId);
    if ((open !== undefined && open !== taskId) || claimedByOther(chiefId, taskId)) {
      return "The chief";
    }
  }
  if (departmentId === undefined) return undefined;
  const active = store.activeTaskOf(departmentId);
  if ((active !== undefined && active !== taskId) || claimedByOther(departmentId, taskId)) {
    return store.getDepartment(departmentId)?.name ?? "The department";
  }
  return undefined;
}

// Check and claim happen at once, so two starts never both pass.
export async function claimDepartment<T>(
  { store, registry }: TeamContext,
  departmentId: string | undefined,
  taskId: string | undefined,
  start: () => Promise<T>,
): Promise<T> {
  const busy = busyName(store, departmentId, taskId);
  if (busy !== undefined) throw new DepartmentBusyError(busy);
  const chiefId = chiefOf(store, taskId);
  const ids = [
    ...(chiefId === undefined ? [] : [chiefId]),
    ...(departmentId === undefined ? [] : [departmentId]),
  ];
  const release = hold(ids, taskId);
  try {
    if (departmentId !== undefined) {
      const leftOpen = store
        .listActiveTasks()
        .filter((task) => task.departmentId === departmentId && task.id !== taskId)
        .flatMap((task) => task.sessions.filter(isOpen));
      const stops = await Promise.allSettled(
        leftOpen.map((session) => registry.stop(session.id, true)),
      );
      throwUnlessStopped(stops, "Some agents of an earlier goal could not be stopped.");
    }
    return await start();
  } finally {
    release();
  }
}

// An agent that ended on its own in the meantime has nothing left to stop.
function throwUnlessStopped(stops: PromiseSettledResult<void>[], message: string): void {
  const failures = stops.flatMap((stop) =>
    stop.status === "rejected" && !(stop.reason instanceof SessionNotRunningError)
      ? [stop.reason]
      : [],
  );
  if (failures.length > 0) throw new AggregateError(failures, message);
}

interface PieceStart {
  parentTaskId: string;
  // The files given with the chief's goal.
  attachments: Attachment[];
  // The chief's goal and the results this piece builds on.
  handOff: string;
  readOnlyPaths: string[];
  // Called before the lead starts.
  onTaskCreated(taskId: string): void;
  // False once the chief's goal was stopped.
  stillWanted(): boolean;
}

function withHandOff(
  message: Message,
  piece: PieceStart | undefined,
  attachments: Attachment[],
): Message {
  const given = attachments.length === 0 ? message : { ...message, attachments };
  return piece === undefined
    ? given
    : {
        ...given,
        text: `${message.text}

${piece.handOff}`,
      };
}

function requireWanted(piece: PieceStart | undefined): void {
  if (piece !== undefined && !piece.stillWanted()) {
    throw new TeamError("The chief's goal was stopped before this piece started.");
  }
}

// A new lead first proposes its team; only the lead starts, as it hands out the work.
export async function startTeamTask(
  context: TeamContext,
  {
    goal,
    team,
    attachments: attachmentIds,
    efficient,
    milestones,
    updates,
    sendResult,
  }: StartTeamTaskRequest,
  piece?: PieceStart,
  origin?: TaskOrigin,
): Promise<SessionRecord> {
  const { store, registry } = context;
  const attachments = [...resolveAttachments(store, attachmentIds), ...(piece?.attachments ?? [])];
  // A piece of a chief's plan follows its goal's mode.
  const parent = {
    ...(piece === undefined ? {} : { parentTaskId: piece.parentTaskId }),
    ...(efficient === undefined ? {} : { efficient }),
    ...(milestones === undefined ? {} : { milestones }),
    ...(updates === undefined ? {} : { updates }),
    // An automation's run sends through its own rules, and a piece reports to the chief.
    ...(sendResult === true && origin === undefined && piece === undefined
      ? { sendResult: true }
      : {}),
    ...(origin === undefined ? {} : { origin }),
  };
  // The upstream departments' folders a piece of a chief's plan may read.
  const withUpstream = (folders: TaskFolders) => ({
    ...folders,
    readOnlyPaths: [...new Set([...folders.readOnlyPaths, ...(piece?.readOnlyPaths ?? [])])],
  });
  if ("workerAgentIds" in team) {
    if (piece !== undefined)
      throw new TeamError("A part of the chief's plan goes to a department.");
    return startGroupTask(context, goal, team, attachments, parent);
  }
  if ("departmentId" in team) {
    const department = store.getDepartment(team.departmentId);
    if (department === undefined) throw new RecordNotFoundError("department");
    const workspaceId = team.workspaceId ?? department.workspaceId;
    if (!department.workspaceIds.includes(workspaceId)) {
      throw new TeamError(`${department.name} does not work in that workspace.`);
    }
    return claimDepartment(context, department.id, undefined, async () => {
      const lead = store.getAgent(department.leadAgentId);
      if (lead === undefined) throw new RecordNotFoundError("agent");
      const folders = foldersForTask(store, workspaceId);
      const task = store.createTask(
        goal,
        { leadAgentId: lead.id, departmentId: department.id },
        { ...parent, workspaceId },
      );
      piece?.onTaskCreated(task.id);
      return startFirstAgent(store, task.id, async () => {
        requireWanted(piece);
        return registry.start({
          taskId: task.id,
          agentId: lead.id,
          options: sessionOptionsFor(store, lead, withUpstream(folders)),
          message: withHandOff(
            leadBrief({
              goal,
              teamName: department.name,
              folders,
              instructions: instructionsFor(store, lead),
              roster: rosterOf(store, department),
              branches: department.branchPerWorker && isRepository(folders.workspacePath),
              codeFlow: department.codeFlow,
              milestones: briefMilestones(store, task.id),
              updates: task.updates === true && task.parentTaskId === undefined,
            }),
            piece,
            attachments,
          ),
        });
      });
    });
  }
  const folders = foldersForTask(store, team.workspaceId);
  const lead = createAgent(store, team.lead, {
    role: "Lead",
    autonomy: team.autonomy,
  });
  const options = sessionOptionsFor(store, lead, withUpstream(folders));
  const task = store.createTask(
    goal,
    { leadAgentId: lead.id, setup: { workspaceId: team.workspaceId, autonomy: team.autonomy } },
    { ...parent, workspaceId: team.workspaceId },
  );
  piece?.onTaskCreated(task.id);
  return startFirstAgent(store, task.id, async () => {
    const message = withHandOff(
      proposeTeamBrief({
        goal,
        folders,
        instructions: instructionsFor(store, lead),
        choices: await harnessChoices(context, options.environment),
      }),
      piece,
      attachments,
    );
    requireWanted(piece);
    return registry.start({ taskId: task.id, agentId: lead.id, options, message });
  });
}

type GroupTeam = Extract<StartTeamTaskRequest["team"], { workerAgentIds: string[] }>;

function groupOf(store: Store, { leadAgentId, workerAgentIds }: GroupTeam) {
  const ids = [leadAgentId, ...workerAgentIds];
  if (new Set(ids).size !== ids.length) throw new TeamError("Each agent can be picked once.");
  const agents = ids.map((id) => {
    const agent = store.getAgent(id);
    if (agent === undefined) throw new RecordNotFoundError("agent");
    return agent;
  });
  const chiefId = store.readSettings().chiefAgentId;
  if (agents.some((agent) => agent.guest === true || agent.id === chiefId)) {
    throw new TeamError("The chief and reviewers cannot join a group task.");
  }
  const [lead, ...workers] = agents;
  if (lead === undefined) throw new RecordNotFoundError("agent");
  return { lead, workers };
}

// Agents the user picked on the floor, each on its own settings, in one workspace (D-63).
async function startGroupTask(
  context: TeamContext,
  goal: string,
  team: GroupTeam,
  attachments: Attachment[],
  modes: Pick<TaskPlacement, "efficient" | "milestones" | "updates">,
): Promise<SessionRecord> {
  const { store, registry } = context;
  const { lead, workers } = groupOf(store, team);
  const ids = [lead.id, ...workers.map((worker) => worker.id)];
  const busy = [...busyAgents(store, ids), ...ids.filter((id) => isClaimed(id))];
  if (busy.length > 0) {
    const names = [...new Set(busy)].map((id) => {
      const agent = store.getAgent(id);
      return agent === undefined ? id : shownName(agent);
    });
    throw new TeamError(`Busy on another task: ${names.join(", ")}.`);
  }
  const release = hold(ids, undefined);
  try {
    const folders = foldersForTask(store, team.workspaceId);
    const task = store.createTask(
      goal,
      { leadAgentId: lead.id, workerAgentIds: team.workerAgentIds },
      { workspaceId: team.workspaceId, ...modes },
    );
    return await startFirstAgent(store, task.id, () =>
      registry.start({
        taskId: task.id,
        agentId: lead.id,
        options: sessionOptionsFor(store, lead, folders),
        message: withHandOff(
          leadBrief({
            goal,
            teamName: groupName(lead),
            folders,
            instructions: instructionsFor(store, lead),
            roster: describeWorkers(store, workers),
            branches: false,
            codeFlow: false,
            fixedTeam: true,
            milestones: briefMilestones(store, task.id),
            updates: task.updates === true,
          }),
          undefined,
          attachments,
        ),
      }),
    );
  } finally {
    release();
  }
}

// Delegations close first, so no "stopped" result wakes the lead being stopped too.
// With the worktrees and check sandboxes made for it.
export async function deleteTask(context: TeamContext, taskId: string): Promise<void> {
  await removeWorktrees(context, taskId);
  await removeSandboxesOf(context.store, taskId);
  await removeHandovers(context.dataFolder, taskId);
  await context.store.deleteTask(taskId);
}

// Between turns, owed nothing, asking nothing and handed nothing: its work was finished.
export function finishedWork(store: Store, session: SessionRecord, waiting: Set<string>): boolean {
  if (store.latestTurn(session.id)?.ended !== true || store.owesTurn(session.id)) return false;
  return !waiting.has(session.id) && store.workingDelegation(session.id) === undefined;
}

// A lead whose workers still work has not finished, however quiet it is.
function stopsAsDone(store: Store, session: SessionRecord, waiting: Set<string>): boolean {
  const leadId = store.getTask(session.taskId)?.leadAgentId;
  const awaitsTeam =
    session.agentId === leadId &&
    (store.listDelegations(session.taskId).some((part) => part.status === "working") ||
      store.listMilestones(session.taskId).some(({ checking }) => checking));
  return !awaitsTeam && finishedWork(store, session, waiting);
}

// The user's stop of one agent: one that had finished ends as done, as in stopTeam.
export async function stopAgent({ store, registry }: TeamContext, sessionId: string) {
  const session = store.getSession(sessionId);
  const waiting = new Set(store.listPendingRequests().requests.map(({ event }) => event.sessionId));
  await registry.stop(sessionId, session !== undefined && stopsAsDone(store, session, waiting));
}

// Done on the user's word. Its finished agents close as an idle stop closes them, so a message
// resumes them and takes the task back to work.
export async function markDone(context: TeamContext, taskId: string): Promise<TaskRecord> {
  const marked = context.store.markReviewed(taskId);
  if (!context.store.listSessions(taskId).some(isOpen)) return marked;
  await stopTeam(context, taskId);
  return context.store.getTask(taskId) ?? marked;
}

// A member that had finished ends as done, like one stopped for being idle; the rest as stopped.
export async function stopTeam({ store, registry }: TeamContext, taskId: string): Promise<void> {
  const delegations = store.listDelegations(taskId);
  const waiting = new Set(store.listPendingRequests().requests.map(({ event }) => event.sessionId));
  const open = store
    .listSessions(taskId)
    .filter(isOpen)
    .map((session) => ({ session, done: stopsAsDone(store, session, waiting) }));
  for (const delegation of delegations) {
    if (delegation.status === "working") store.endDelegation(delegation.id, "stopped");
  }
  // Its checker goes with the rest, and one in line for a checker leaves the line.
  for (const milestone of store.listMilestones(taskId)) {
    if (milestone.checking) store.updateMilestone(milestone.id, { checking: undefined });
  }
  const stops = await Promise.allSettled(
    open.map(({ session, done }) => registry.stop(session.id, done)),
  );
  throwUnlessStopped(stops, "Some members could not be stopped.");
}

type CutOffBy = "restart" | "pause";

const CUT_OFF: Record<CutOffBy, { opening: string; summary: string }> = {
  restart: { opening: "Office Town was closed", summary: "Work stopped when Office Town closed" },
  pause: {
    opening: "The user's plan passed 95% of a usage window, so your team was paused",
    summary: "Work stopped by the usage pause",
  },
};

function cutOffNotice(store: Store, cut: DelegationRecord[], by: CutOffBy): string {
  const lines = cut.map((delegation) => {
    const name = store.getAgent(delegation.workerAgentId)?.name ?? "A worker";
    const brief =
      delegation.brief.length > SHOWN_BRIEF
        ? `${delegation.brief.slice(0, SHOWN_BRIEF)}…`
        : delegation.brief;
    return `- ${name}: ${brief}`;
  });
  return `${CUT_OFF[by].opening} while your team worked, and this work was cut off before it finished:\n${lines.join("\n")}\n\nHand it out again with delegate if it is still needed.`;
}

// Pieces that ended after the chief's latest session did, so it never got their results.
function missedResults(store: Store, taskId: string, chief: SessionRecord): string[] {
  if (!isChiefTask(store, taskId)) return [];
  const since = Date.parse(chief.endedAt ?? store.latestTurn(chief.id)?.at ?? chief.createdAt);
  return store.listPieces(taskId).flatMap((piece) => {
    const { status, endedAt } = piece;
    if (status !== "done" && status !== "failed" && status !== "stopped") return [];
    if (endedAt === undefined || Date.parse(endedAt) <= since) return [];
    return [pieceResult(departmentNameOf(store, piece), piece.title, status, piece.result ?? "")];
  });
}

// Results that ended while the lead was stopped or cut off, oldest first (D-120).
function owedResults(store: Store, taskId: string): { ids: string[]; texts: string[] } {
  const ids = store.recovery.owedResults(taskId);
  const delegations = new Map(store.listDelegations(taskId).map((one) => [one.id, one]));
  const texts = ids.flatMap((id) => {
    const delegation = delegations.get(id);
    if (delegation === undefined || delegation.status === "working") return [];
    const outcome = delegation.status === "interrupted" ? "stopped" : delegation.status;
    const name = store.getAgent(delegation.workerAgentId)?.name ?? "A worker";
    return [resultText(name, outcome, delegation.result ?? "")];
  });
  return { ids, texts };
}

// Resumes the lead after a restart, told which work was cut off, the results it never got and, for
// the chief, missed results.
export async function continueTeam(
  context: TeamContext,
  taskId: string,
  prompt: string | undefined,
  attachments: Attachment[] = [],
  by: CutOffBy = "restart",
): Promise<SessionRecord> {
  const { store, registry } = context;
  const task = store.getTask(taskId);
  if (task === undefined) throw new RecordNotFoundError("task");
  if (task.leadAgentId === undefined) throw new TeamError("This task has no team to continue.");
  const lead = latestSession(context, taskId, task.leadAgentId);
  if (lead === undefined) throw new TeamError("This task's lead never started.");
  if (isOpen(lead)) throw new TeamError("The lead is already at work.");
  return claimDepartment(context, task.departmentId, taskId, async () => {
    const delegations = store.listDelegations(taskId);
    const cut = delegations.filter((one) => one.status === "interrupted");
    // Work its worker was handed again since was not lost (stores from before every resume continued).
    const lost = cut.filter(
      (one) =>
        !delegations.some(
          (later) => later.workerAgentId === one.workerAgentId && later.createdAt > one.createdAt,
        ),
    );
    const missed = missedResults(store, taskId, lead);
    const owed = owedResults(store, taskId);
    const notices = [
      ...(owed.texts.length === 0
        ? []
        : [`While you were not running, these results came in:\n\n${owed.texts.join("\n\n")}`]),
      ...(lost.length === 0 ? [] : [cutOffNotice(store, lost, by)]),
      ...(missed.length === 0
        ? []
        : [
            `While you were not running, these pieces of your plan ended:\n\n${missed.join("\n\n")}`,
          ]),
    ];
    const added = prompt === undefined || prompt === "" ? "" : `\n\nThe user adds: ${prompt}`;
    const summary =
      lost.length > 0
        ? `${CUT_OFF[by].summary}: ${lost.length}`
        : `Results that came while you were not running: ${owed.texts.length + missed.length}`;
    const message: Message = {
      ...(notices.length === 0
        ? { text: prompt || "Continue where you left off." }
        : { text: `${notices.join("\n\n")}${added}`, origin: { kind: "notice", summary } }),
      ...(attachments.length === 0 ? {} : { attachments }),
    };
    // Resumed first, so the goal is at work again before the cut-off work stops counting as out.
    // The user's own words are the go-ahead to start over once the conversation is gone.
    const resumed =
      prompt === undefined
        ? registry.resume(lead.id, message)
        : resumeOrStartOver(context, lead, message);
    const record = await resumed;
    for (const delegation of cut) store.endDelegation(delegation.id, "stopped");
    for (const id of owed.ids) store.recovery.resultDelivered(id);
    return record;
  });
}

// The user's word to an agent that is not running. A lead always goes on as Continue does, so it
// hears which work a restart cut off and that work stops holding the department.
export async function resumeInTask(
  context: TeamContext,
  session: SessionRecord,
  message: Message,
): Promise<SessionRecord> {
  const task = context.store.getTask(session.taskId);
  if (task !== undefined && task.leadAgentId === session.agentId) {
    return continueTeam(context, task.id, message.text, message.attachments);
  }
  return claimDepartment(context, task?.departmentId, session.taskId, () =>
    resumeOrStartOver(context, session, message),
  );
}
