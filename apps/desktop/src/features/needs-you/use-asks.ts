import { useMemo } from "react";
import { useApp } from "../../store/app-store.ts";
import { useWorkspaces } from "../../store/workspaces.ts";
import { type Ask, buildAsks } from "./queue.ts";

// Every request waiting on the user, most urgent first: Needs you's queue, also on Home.
export function useAsks(): Ask[] {
  const waiting = useApp((state) => state.waiting);
  const sessions = useApp((state) => state.sessions);
  const tasks = useApp((state) => state.tasks);
  const agents = useApp((state) => state.agents);
  const departments = useApp((state) => state.departments);
  const harnesses = useApp((state) => state.harnesses);
  const workspaces = useWorkspaces();
  return useMemo(
    () =>
      buildAsks({
        waiting,
        sessions,
        tasks,
        agents,
        departments,
        workspaces,
        harnessName: (harness) =>
          harnesses.find((known) => known.harness === harness)?.name ?? harness,
      }),
    [waiting, sessions, tasks, agents, departments, workspaces, harnesses],
  );
}
