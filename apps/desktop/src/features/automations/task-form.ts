import type {
  AutomationTask,
  Autonomy,
  DepartmentRecord,
  HarnessDescription,
  RoleSettings,
  WorkspaceRecord,
} from "@office-town/contract";
import { defaultWorkspace } from "../../store/workspaces.ts";
import { DEFAULT_CHOICES, type HarnessChoices, loadRemembered } from "../new-task/choices.ts";
import { startingOptions, type TaskOptions } from "../task/task-options.ts";

export type WhoKind = AutomationTask["kind"];

// What the setup page holds of the task each run starts; its files are kept beside it.
export interface TaskForm {
  who: WhoKind;
  prompt: string;
  departmentId: string | undefined;
  departmentWorkspaceId: string | undefined;
  harness: string | undefined;
  choices: HarnessChoices;
  profileId: string | undefined;
  // Only when picked for this automation; otherwise Settings' default (D-111).
  level: Autonomy | undefined;
  workspaceId: string | undefined;
  options: Partial<TaskOptions>;
}

// The level is no longer kept with the AI choices (D-111).
const withoutLevel = ({ autonomy: _, ...choices }: HarnessChoices): HarnessChoices => choices;

// A new one starts on the assistant and the AI the last task used.
export function blankTask(): TaskForm {
  const remembered = loadRemembered();
  const harness = remembered.harness;
  const kept = harness === undefined ? undefined : remembered.byHarness[harness];
  return {
    who: "assistant",
    prompt: "",
    departmentId: undefined,
    departmentWorkspaceId: undefined,
    harness,
    choices: kept === undefined ? DEFAULT_CHOICES : withoutLevel(kept),
    profileId: undefined,
    level: undefined,
    workspaceId: remembered.workspaceId,
    options: {},
  };
}

export const promptOf = (task: AutomationTask) =>
  task.kind === "assistant" ? task.request.prompt : task.request.goal;

export function taskFormOf(task: AutomationTask): TaskForm {
  const { request } = task;
  const options = {
    ...(request.efficient === undefined ? {} : { efficient: request.efficient }),
    ...(request.milestones === undefined ? {} : { milestones: request.milestones }),
    ...(request.updates === undefined ? {} : { updates: request.updates }),
  };
  const base: TaskForm = { ...blankTask(), who: task.kind, prompt: promptOf(task), options };
  if (task.kind === "department") {
    return {
      ...base,
      departmentId: task.request.team.departmentId,
      departmentWorkspaceId: task.request.team.workspaceId,
    };
  }
  if (task.kind === "chief") return base;
  const { agent, autonomy, workspaceId } = task.request;
  const settings = "settings" in agent ? agent.settings : undefined;
  return {
    ...base,
    level: autonomy,
    workspaceId,
    profileId: "profileId" in agent ? agent.profileId : undefined,
    ...(settings === undefined
      ? {}
      : {
          harness: settings.harness,
          choices: {
            environment: settings.environment,
            recentModels: [],
            ...(settings.model === undefined ? {} : { model: settings.model }),
            ...(settings.effort === undefined ? {} : { effort: settings.effort }),
          },
        }),
  };
}

// The AI an assistant runs on, from the harness picked and its choices.
export function settingsOf(
  form: TaskForm,
  harnesses: readonly HarnessDescription[],
): RoleSettings | undefined {
  const description = harnesses.find((known) => known.harness === form.harness) ?? harnesses[0];
  if (description === undefined) return undefined;
  const { environment, model, effort } = form.choices;
  return {
    harness: description.harness,
    environment,
    ...(model === undefined ? {} : { model }),
    ...(effort === undefined ? {} : { effort }),
  };
}

export interface TaskContext {
  departments: Record<string, DepartmentRecord>;
  hasChief: boolean;
  workspaces: readonly WorkspaceRecord[];
  harnesses: readonly HarnessDescription[];
  attachments: readonly string[];
  defaults: TaskOptions;
  defaultLevel: Autonomy;
}

// A department's runs work in its default unless another of its workspaces is picked.
export function departmentWorkspaceOf(
  department: DepartmentRecord,
  picked: string | undefined,
): string {
  return picked !== undefined && department.workspaceIds.includes(picked)
    ? picked
    : department.workspaceId;
}

// The task each run starts, or what it still needs, in one sentence.
export function buildTask(
  form: TaskForm,
  context: TaskContext,
): { task: AutomationTask } | { missing: string } {
  const goal = form.prompt.trim();
  if (goal === "") return { missing: "Write what each run does." };
  const options = startingOptions(context.defaults, form.options);
  const files = context.attachments.length === 0 ? {} : { attachments: [...context.attachments] };
  if (form.who === "chief") {
    if (!context.hasChief) return { missing: "Add a chief first." };
    return { task: { kind: "chief", request: { goal, ...files, ...options } } };
  }
  if (form.who === "department") {
    const department =
      form.departmentId === undefined ? undefined : context.departments[form.departmentId];
    if (department === undefined) return { missing: "Choose the department that does it." };
    const team = {
      departmentId: department.id,
      workspaceId: departmentWorkspaceOf(department, form.departmentWorkspaceId),
    };
    return { task: { kind: "department", request: { goal, team, ...files, ...options } } };
  }
  const settings = settingsOf(form, context.harnesses);
  if (settings === undefined) return { missing: "Set up a provider first." };
  const workspace = defaultWorkspace([...context.workspaces], form.workspaceId);
  if (workspace === undefined) return { missing: "Choose a workspace." };
  return {
    task: {
      kind: "assistant",
      request: {
        prompt: goal,
        agent: {
          settings,
          ...(form.profileId === undefined ? {} : { profileId: form.profileId }),
        },
        autonomy: form.level ?? context.defaultLevel,
        workspaceId: workspace.id,
        ...files,
        ...options,
      },
    },
  };
}
