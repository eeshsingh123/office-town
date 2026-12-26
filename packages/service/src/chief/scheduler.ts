import type {
  PlanPiece,
  SessionRecord,
  StartTeamTaskRequest,
  TaskRecord,
} from "@office-town/contract";
import { progressNudge } from "../feed/progress.ts";
import { progressLine } from "../goal/record.ts";
import { earlierRun } from "../queue/admission.ts";
import { RecordNotFoundError, type Store } from "../store/store.ts";
import { latestSession, tellLead } from "../team/lead.ts";
import { DepartmentBusyError, type TeamContext } from "../team/members.ts";
import { startTeamTask } from "../team/team-tasks.ts";
import { handOff, type PieceEnding, pieceResult } from "./briefs.ts";
import { isChiefTask } from "./chief.ts";
import { startQueuedGoal } from "./goals.ts";
import { departmentNameOf, readOnlyFolders, workspaceOf } from "./piece-folders.ts";
import { pieceLines } from "./piece-lines.ts";

const OPEN = new Set<PlanPiece["status"]>(["waiting", "queued", "working"]);

// A new department's lead first proposes its team.
function teamOf(store: Store, piece: PlanPiece): StartTeamTaskRequest["team"] {
  if (piece.departmentId !== undefined) {
    const { departmentId } = piece;
    const workspaceId = workspaceOf(store, piece);
    return workspaceId === undefined ? { departmentId } : { departmentId, workspaceId };
  }
  if (piece.newDepartment === undefined) throw new RecordNotFoundError("department");
  const { lead, workspaceId, autonomy } = piece.newDepartment;
  return { lead: { settings: lead }, workspaceId, autonomy };
}

// A new department whose team the user declined never joined one, so its piece is not done.
function endingOf(store: Store, task: TaskRecord, lead: SessionRecord | undefined): PieceEnding {
  if (lead === undefined || lead.status === "failed") return "failed";
  if (lead.status === "stopped") return "stopped";
  const outcome = store.latestTurn(lead.id)?.outcome;
  if (outcome === "failed" || task.departmentId === undefined) return "failed";
  return outcome === "interrupted" ? "stopped" : "done";
}

// From the lead's latest session in the task that said anything.
function lastWords(store: Store, task: TaskRecord): string {
  const sessions = store
    .listSessions(task.id)
    .filter((session) => session.agentId === task.leadAgentId)
    .reverse();
  for (const session of sessions) {
    const text = store.lastMessage(session.id);
    if (text !== undefined) return text;
  }
  return "";
}

// Runs once at a time, so two triggers never start the same piece twice.
export class Scheduler {
  readonly #context: TeamContext;
  #running: Promise<void> = Promise.resolve();

  constructor(context: TeamContext) {
    this.#context = context;
    context.store.subscribe((change) => {
      if (change.type === "task") this.#taskChanged(change.task);
      if (change.type === "task.deleted") void this.advance();
      // A run a part gave way to was cancelled or skipped before it started.
      if (change.type === "queue" && change.entry.what.kind === "run") {
        if (change.entry.state === "skipped" || change.entry.state === "cancelled") {
          void this.advance();
        }
      }
    });
  }

  advance(): Promise<void> {
    this.#running = this.#running
      .then(() => this.#advance())
      .catch((error: unknown) => console.error("Could not start the next work.", error));
    return this.#running;
  }

  #taskChanged(task: TaskRecord): void {
    const { store } = this.#context;
    const piece = task.parentTaskId === undefined ? undefined : store.pieceOfTask(task.id);
    // A new department's team was approved, so its piece now names it.
    if (
      piece !== undefined &&
      piece.departmentId === undefined &&
      task.departmentId !== undefined
    ) {
      store.updatePiece(piece.id, { departmentId: task.departmentId });
    }
    if (task.state !== "ended") return;
    if (piece?.status === "working") this.#finish(piece, task);
    if (isChiefTask(store, task.id)) this.#dropUnstarted(task.id);
    void this.advance();
  }

  #dropUnstarted(taskId: string): void {
    const { store } = this.#context;
    for (const piece of store.listPieces(taskId)) {
      if (piece.status === "waiting" || piece.status === "queued") {
        store.updatePiece(piece.id, { status: "dropped" });
      }
    }
  }

  #finish(piece: PlanPiece, task: TaskRecord): void {
    const { store } = this.#context;
    const lead =
      task.leadAgentId === undefined
        ? undefined
        : latestSession(this.#context, task.id, task.leadAgentId);
    this.#end(piece, endingOf(store, task, lead), lastWords(store, task));
  }

  // Told before the piece ends, so the chief owes a turn and its goal never reads finished in between.
  #end(piece: PlanPiece, ending: PieceEnding, result: string): void {
    const { store } = this.#context;
    const last =
      ending === "done" &&
      !store.listPieces(piece.taskId).some((each) => each.id !== piece.id && OPEN.has(each.status));
    const summary = last
      ? "\n\nNo piece of the plan is left open. Compare the results with the goal, part by part. If something is missing, propose a changed plan with propose_plan; else give the user a short account of the whole goal."
      : "";
    const progress =
      piece.pieceTaskId === undefined ? undefined : progressLine(store, piece.pieceTaskId);
    const reached = progress === undefined ? "" : `\n\n${progress}.`;
    const told = tellLead(this.#context, piece.taskId, {
      text: `${pieceResult(departmentNameOf(store, piece), piece.title, ending, result)}${reached}${summary}${ending === "done" ? progressNudge(store, piece.taskId) : ""}`,
      origin: { kind: "piece", pieceId: piece.id, outcome: ending },
    });
    store.updatePiece(piece.id, { status: ending, result });
    told.catch((error: unknown) => {
      console.error(`Could not give the chief the result of "${piece.title}".`, error);
    });
  }

  async #advance(): Promise<void> {
    const { store } = this.#context;
    await startQueuedGoal(this.#context);
    for (const { id } of store.listOpenPieces()) {
      const piece = store.getPiece(id);
      if (piece === undefined) continue;
      // Its task was deleted before it ended.
      if (piece.status === "working" && piece.pieceTaskId === undefined) {
        this.#end(piece, "stopped", "");
        continue;
      }
      if (piece.status !== "waiting" && piece.status !== "queued") continue;
      const goal = store.getTask(piece.taskId);
      if (goal === undefined || goal.state === "ended") continue;
      const pieces = store.listPieces(piece.taskId);
      const ready = piece.waitsOn.every(
        (upstream) => pieces.find((each) => each.id === upstream)?.status === "done",
      );
      if (!ready) continue;
      if (
        piece.departmentId !== undefined &&
        (store.activeTaskOf(piece.departmentId) !== undefined ||
          earlierRun(store, piece.departmentId, Date.parse(piece.createdAt)))
      ) {
        if (piece.status !== "queued") store.updatePiece(piece.id, { status: "queued" });
        continue;
      }
      await this.#start(piece, pieces, goal);
    }
  }

  async #start(piece: PlanPiece, pieces: PlanPiece[], goal: TaskRecord): Promise<void> {
    const { store } = this.#context;
    const chief = goal.leadAgentId === undefined ? undefined : store.getAgent(goal.leadAgentId);
    if (chief === undefined) throw new RecordNotFoundError("agent");
    const readOnlyPaths = readOnlyFolders(store, piece, pieces);
    const upstream = pieces.filter((each) => piece.waitsOn.includes(each.id));
    const text = handOff({
      chief: chief.name,
      chiefGoal: goal.prompt,
      title: piece.title,
      newDepartment: piece.newDepartment,
      upstream: upstream.map((each) => ({
        department: departmentNameOf(store, each),
        title: each.title,
        result: each.result ?? "",
      })),
      others: pieceLines(
        store,
        pieces.filter((each) => each.id !== piece.id),
      ),
      readOnly: readOnlyPaths,
    });
    store.updatePiece(piece.id, { status: "working" });
    try {
      await startTeamTask(
        this.#context,
        { goal: piece.brief, team: teamOf(store, piece) },
        {
          parentTaskId: goal.id,
          attachments: store.taskAttachments(goal.id),
          handOff: text,
          readOnlyPaths,
          onTaskCreated: (taskId) => {
            store.updatePiece(piece.id, { pieceTaskId: taskId });
          },
          stillWanted: () => store.getPiece(piece.id)?.status === "working",
        },
      );
    } catch (error) {
      const current = store.getPiece(piece.id);
      // Its goal was stopped meanwhile.
      if (current?.status !== "working") return;
      // Someone gave the department a goal of its own meanwhile.
      if (error instanceof DepartmentBusyError) {
        store.updatePiece(piece.id, { status: "queued" });
        return;
      }
      const reason = error instanceof Error ? error.message : String(error);
      this.#end(current, "failed", `It could not start: ${reason}`);
    }
  }
}
