import type { MilestoneRecord, PlanPiece } from "@office-town/contract";
import { useMemo } from "react";
import { useApp } from "../../store/app-store.ts";
import { milestonesOf } from "../../store/milestones.ts";
import type { Count } from "../../ui/Marks.tsx";

// None until its first milestone is written.
export function goalCount(
  milestones: Record<string, MilestoneRecord>,
  taskId: string,
): Count | undefined {
  const own = milestonesOf(milestones, taskId);
  if (own.length === 0) return undefined;
  return { done: own.filter((one) => one.status === "met").length, all: own.length };
}

export function useGoalCount(taskId: string | undefined): Count | undefined {
  const milestones = useApp((state) => state.milestones);
  return useMemo(
    () => (taskId === undefined ? undefined : goalCount(milestones, taskId)),
    [milestones, taskId],
  );
}

// A chief's goal counts its departments' pieces.
export function pieceCount(
  pieces: Record<string, PlanPiece>,
  taskId: string | undefined,
): Count | undefined {
  const own = Object.values(pieces).filter(
    (piece) => piece.taskId === taskId && piece.status !== "dropped",
  );
  if (own.length === 0) return undefined;
  return { done: own.filter((piece) => piece.status === "done").length, all: own.length };
}
