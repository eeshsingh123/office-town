import type { DepartmentRecord, EverydayAutonomy } from "@office-town/contract";
import { api } from "../../api/client.ts";
import { type AppState, useApp } from "../../store/app-store.ts";
import { showToast } from "../../ui/Toast.tsx";
import { loadRemembered } from "../new-task/choices.ts";

// The choices a task makes for itself, with the same words wherever they are picked: Settings
// for new tasks, the composer's Options, and a running task's run card.
export type TaskMode = "milestones" | "efficient";
export type TaskOption = TaskMode | "updates";

export const MODES: { key: TaskMode; label: string; hint: string }[] = [
  {
    key: "milestones",
    label: "Milestones",
    hint: "The work is planned in milestones, and another agent tries each one before the next.",
  },
  {
    key: "efficient",
    label: "Efficient",
    hint: "Uses fewer tokens: a long chat carries on in a new one, with what matters kept.",
  },
];

export const UPDATES = {
  label: "Progress updates",
  hint: "The agent leading the task posts its progress to Feed.",
};

export type TaskOptions = Record<TaskOption, boolean>;
// Unset where the app has no one answer: a chief's goal goes by each department's own.
export type Modes = Record<TaskMode, boolean | undefined>;

const DEFAULTS = {
  efficient: "efficientByDefault",
  milestones: "milestonesByDefault",
  updates: "updatesByDefault",
} as const satisfies Record<TaskOption, keyof AppState>;

export function useTaskDefaults(): TaskOptions {
  const efficient = useApp((state) => state.efficientByDefault);
  const milestones = useApp((state) => state.milestonesByDefault);
  const updates = useApp((state) => state.updatesByDefault);
  return { efficient, milestones, updates };
}

// What a task starts with before anything is picked for it, as the core works it out.
export function modesFor(
  who: DepartmentRecord | "chief" | "new-team" | "assistant",
  defaults: TaskOptions,
): Modes {
  if (who === "chief") return { milestones: undefined, efficient: undefined };
  if (who === "new-team") return { milestones: true, efficient: defaults.efficient };
  return who === "assistant" ? defaults : who;
}

// A task in Efficient mode starts without updates unless the user picks them (D-141).
export const startsUpdates = (defaults: TaskOptions, efficient: boolean | undefined) =>
  defaults.updates && efficient !== true;

// Saved at once; put back if the core refuses it.
export function saveTaskDefault(key: TaskOption, on: boolean): void {
  useApp.setState({ [DEFAULTS[key]]: on });
  api.saveTaskDefaults({ [key]: on }).catch(() => {
    useApp.setState({ [DEFAULTS[key]]: !on });
    showToast("The choice could not be saved.");
  });
}

// The level new tasks, teams and departments start at (D-111). Each can still pick its own.
export function useDefaultLevel(): EverydayAutonomy {
  return useApp((state) => state.autonomyByDefault) ?? "full";
}

export const defaultLevel = (): EverydayAutonomy => useApp.getState().autonomyByDefault ?? "full";

export function saveDefaultLevel(level: EverydayAutonomy): void {
  const before = useApp.getState().autonomyByDefault;
  useApp.setState({ autonomyByDefault: level });
  api.saveTaskDefaults({ autonomy: level }).catch(() => {
    useApp.setState({ autonomyByDefault: before });
    showToast("The choice could not be saved.");
  });
}

// Before D-111 the composer remembered a level for each AI app. Someone who had Manual there keeps
// it as the default, so nobody is moved to Auto without picking it.
export function adoptRememberedLevel(): void {
  if (useApp.getState().autonomyByDefault !== undefined) return;
  const remembered = loadRemembered();
  const last =
    remembered.harness === undefined ? undefined : remembered.byHarness[remembered.harness];
  if (last?.autonomy === "supervised") saveDefaultLevel("supervised");
}

// Send result is a task's own, with no default in Settings.
export function setTaskOption(taskId: string, key: TaskOption | "sendResult", on: boolean): void {
  api
    .setTaskOptions(taskId, { [key]: on })
    .catch(() => showToast("The choice could not be saved."));
}
