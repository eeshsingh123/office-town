import type { DraftProgress } from "@office-town/contract";
import { create } from "zustand";
import { onChange } from "../../store/live.ts";

// By draft id: the newest progress the core sent for each draft being written.
const useProgress = create<Record<string, DraftProgress>>(() => ({}));

onChange((change) => {
  if (change.type !== "draft.progress") return;
  useProgress.setState({ [change.progress.draftId]: change.progress });
});

export const useDraftProgress = (draftId: string | undefined) =>
  useProgress((all) => (draftId === undefined ? undefined : all[draftId]));

// The newest progress, read once, such as to keep a finished draft's steps.
export const progressOf = (draftId: string): DraftProgress | undefined =>
  useProgress.getState()[draftId];

export function forgetProgress(draftId: string): void {
  const { [draftId]: _, ...rest } = useProgress.getState();
  useProgress.setState(rest, true);
}
