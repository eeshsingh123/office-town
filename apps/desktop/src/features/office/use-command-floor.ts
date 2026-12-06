import type { DepartmentRecord, TaskRecord } from "@office-town/contract";
import { useMemo } from "react";
import { useApp } from "../../store/app-store.ts";
import { chiefDoor, chiefGoal, type DoorChip, departmentDoor } from "./doors.ts";
import { type Link, planLinks } from "./plan-links.ts";

export const CHIEF_ROOM = "chief";

const lastGoal = (tasks: readonly TaskRecord[], chiefId: string) =>
  tasks
    .filter((task) => task.leadAgentId === chiefId && task.parentTaskId === undefined)
    .reduce<TaskRecord | undefined>(
      (latest, task) => (latest === undefined || task.createdAt > latest.createdAt ? task : latest),
      undefined,
    );

// An older goal's plan may not be loaded, so its lines come from the parts it started.
function settledLinks(tasks: readonly TaskRecord[], goalId: string): Link[] {
  const departments = new Set(
    tasks.flatMap((task) =>
      task.parentTaskId === goalId && task.departmentId !== undefined ? [task.departmentId] : [],
    ),
  );
  return [...departments].map((to) => ({ from: CHIEF_ROOM, to, state: "done" }));
}

// The current plan's links, its goal's id, and each room's door chips (M5.4).
export function useCommandFloor(departments: readonly DepartmentRecord[]): {
  links: Link[];
  goalId: string | undefined;
  doors: Record<string, DoorChip[]>;
} {
  const tasks = useApp((state) => state.tasks);
  const pieces = useApp((state) => state.pieces);
  const chiefId = useApp((state) => state.chiefId);
  const waiting = useApp((state) => state.waiting);
  const sessions = useApp((state) => state.sessions);
  const agents = useApp((state) => state.agents);
  const departmentRecords = useApp((state) => state.departments);

  return useMemo(() => {
    const allTasks = Object.values(tasks).map(({ task }) => task);
    const goal = chiefId === undefined ? undefined : chiefGoal(allTasks, chiefId);
    const plan = Object.values(pieces).filter((piece) => piece.taskId === goal?.id);
    // With no goal at work, the last one's lines stay, so the floor shows which departments
    // the chief used.
    const last = goal ?? (chiefId === undefined ? undefined : lastGoal(allTasks, chiefId));
    // Agents, not requests: one agent asking twice is one that needs you.
    const askers = [
      ...new Set(
        Object.values(waiting).flatMap(
          ({ event }) => agents[sessions[event.sessionId]?.agentId ?? ""] ?? [],
        ),
      ),
    ];
    const doors: Record<string, DoorChip[]> = {};
    for (const department of departments) {
      doors[department.id] = departmentDoor({
        department,
        tasks: allTasks,
        pieces: plan,
        departments: departmentRecords,
        needsYou: askers.filter((agent) => agent.departmentId === department.id).length,
      });
    }
    if (chiefId !== undefined) {
      doors[CHIEF_ROOM] = chiefDoor(goal, askers.filter((agent) => agent.id === chiefId).length);
    }
    const lastPlan = Object.values(pieces).filter((piece) => piece.taskId === last?.id);
    const links =
      goal !== undefined || last === undefined || lastPlan.length > 0
        ? planLinks(goal === undefined ? lastPlan : plan, CHIEF_ROOM)
        : settledLinks(allTasks, last.id);
    return { links, goalId: last?.id, doors };
  }, [tasks, pieces, chiefId, waiting, sessions, agents, departments, departmentRecords]);
}
