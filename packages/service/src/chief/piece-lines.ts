import type { PlanPiece } from "@office-town/contract";
import { progressLine } from "../goal/record.ts";
import type { Store } from "../store/store.ts";
import { departmentNameOf } from "./piece-folders.ts";

const STATES: Record<PlanPiece["status"], string> = {
  waiting: "waits on another part",
  queued: "waits for its department",
  working: "at work",
  done: "done",
  failed: "failed",
  stopped: "stopped",
  dropped: "dropped",
};

// One line per department's part of a chief's plan: who does what, and how far it is.
export function pieceLines(store: Store, pieces: PlanPiece[]): string {
  return pieces
    .filter((piece) => piece.status !== "dropped")
    .map((piece) => {
      const progress =
        piece.pieceTaskId === undefined ? undefined : progressLine(store, piece.pieceTaskId);
      const reached = progress === undefined ? "" : `, ${progress}`;
      return `- ${departmentNameOf(store, piece)}, "${piece.title}": ${STATES[piece.status]}${reached}`;
    })
    .join("\n");
}

// What the other departments do, for the lead of one part.
export function otherPieces(store: Store, taskId: string): string {
  const own = store.pieceOfTask(taskId);
  if (own === undefined) return "";
  return pieceLines(
    store,
    store.listPieces(own.taskId).filter((piece) => piece.id !== own.id),
  );
}
