import { useMemo, useRef } from "react";
import { useApp } from "../../store/app-store.ts";
import { type BuiltRows, buildRows, type Item } from "./task-list.ts";

// The loaded tasks as Tasks rows, each with the one status every screen shows.
export function useTaskItems(now: number): Item[] {
  const tasks = useApp((state) => state.tasks);
  const sessions = useApp((state) => state.sessions);
  const agents = useApp((state) => state.agents);
  const departments = useApp((state) => state.departments);
  const pieces = useApp((state) => state.pieces);
  const waiting = useApp((state) => state.waiting);
  const traces = useApp((state) => state.traces);
  const chiefId = useApp((state) => state.chiefId);
  const milestones = useApp((state) => state.milestones);
  const built = useRef<BuiltRows>(undefined);
  return useMemo(() => {
    const known = {
      tasks,
      sessions,
      agents,
      departments,
      pieces,
      waiting,
      traces,
      chiefId,
      milestones,
    };
    built.current = buildRows(known, now, built.current);
    return [...built.current.rows.values()];
  }, [tasks, sessions, agents, departments, pieces, waiting, traces, chiefId, milestones, now]);
}
