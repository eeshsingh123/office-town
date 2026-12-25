import type { OutputRecord, TaskOutputs } from "@office-town/contract";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../api/client.ts";
import { useApp } from "../../store/app-store.ts";
import { afterReplays } from "../../store/live.ts";
import { isOpen } from "../../store/records.ts";

// Changed files and sites only show on a read, so one runs this often while agents work.
const REREAD_MS = 15_000;

// A task's results, newest first, from the live store.
export function useResults(taskId: string): OutputRecord[] {
  const outputs = useApp((state) => state.outputs);
  return useMemo(
    () =>
      Object.values(outputs)
        .filter((output) => output.taskId === taskId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [outputs, taskId],
  );
}

// The results of a task and of a goal's parts, which departments did as tasks of their own.
export function useAllResults(taskId: string): OutputRecord[] {
  const outputs = useApp((state) => state.outputs);
  const tasks = useApp((state) => state.tasks);
  return useMemo(
    () =>
      Object.values(outputs)
        .filter(
          (output) =>
            output.taskId === taskId || tasks[output.taskId]?.task.parentTaskId === taskId,
        )
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [outputs, tasks, taskId],
  );
}

// Read every few seconds while agents work; given `settled`, only when their work starts or ends.
export function useTaskOutputs(taskId: string, settled?: boolean) {
  const results = useResults(taskId);
  const working = useApp((state) =>
    (state.tasks[taskId]?.sessionIds ?? []).some((id) => {
      const session = state.sessions[id];
      return session !== undefined && isOpen(session);
    }),
  );
  const [outputs, setOutputs] = useState<TaskOutputs>();
  const [failed, setFailed] = useState(false);
  const read = useCallback(() => {
    afterReplays()
      .then(() => api.taskOutputs(taskId))
      .then((read) => {
        // The app loads only the latest results across tasks, so an older task's come from its
        // read; those it holds stay, as live changes keep them current.
        const missing = read.results.filter(
          (one) => useApp.getState().outputs[one.id] === undefined,
        );
        if (missing.length > 0) {
          useApp.setState((state) => ({
            outputs: {
              ...Object.fromEntries(missing.map((one) => [one.id, one])),
              ...state.outputs,
            },
          }));
        }
        setOutputs(read);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, [taskId]);
  const shownAt = results[0]?.updatedAt;
  // biome-ignore lint/correctness/useExhaustiveDependencies: read again whenever a result is shown or changes, or work starts or ends
  useEffect(() => read(), [read, shownAt, settled]);
  useEffect(() => {
    if (!working || settled !== undefined) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") read();
    }, REREAD_MS);
    return () => clearInterval(timer);
  }, [read, working, settled]);
  return { results, outputs, failed, read };
}
