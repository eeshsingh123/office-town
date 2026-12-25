import type { ChangedFile } from "@office-town/contract";
import { useMemo } from "react";
import { useApp } from "../../store/app-store.ts";
import { writeKept } from "../../store/kept.ts";
import type { FileOpener } from "../../ui/Markdown.tsx";
import { extensionOf } from "./kinds.ts";
import { openOutput } from "./OutputCards.tsx";
import { pickedIn } from "./OutputsPane.tsx";
import { useAllResults, useTaskOutputs } from "./use-task-outputs.ts";

const folded = (path: string) => path.replaceAll("\\", "/").replace(/^\.\//, "").toLowerCase();

function names(path: string, said: string): boolean {
  const whole = folded(path);
  return whole === said || whole.endsWith(`/${said}`);
}

function openChanged(taskId: string, file: ChangedFile): void {
  writeKept(pickedIn(taskId), { kind: "file", file });
  useApp.setState({ view: { name: "task", taskId, tab: "outputs" } });
}

// How a file an agent names in its reply opens in Outputs: a result it showed, else a file it
// changed. Anything else stays plain text.
export function useFileOpener(taskId: string, settled: boolean): FileOpener {
  const results = useAllResults(taskId);
  const { outputs } = useTaskOutputs(taskId, settled);
  const changed = outputs?.changed;
  return useMemo(
    () => (text) => {
      if (extensionOf(text) === "") return undefined;
      const said = folded(text);
      const result = results.find(
        ({ target }) => target.kind === "file" && names(target.path, said),
      );
      if (result !== undefined) return () => openOutput(result);
      const file = changed?.find((one) => !one.deleted && names(one.path, said));
      return file === undefined ? undefined : () => openChanged(taskId, file);
    },
    [taskId, results, changed],
  );
}
