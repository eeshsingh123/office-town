import type { AutomationRecord, AutomationTask } from "@office-town/contract";
import { Copy, Pencil, Play, Power, Trash2 } from "lucide-react";
import { api } from "../../api/client.ts";
import { nameOf } from "../../store/agent-names.ts";
import { navigate, useApp } from "../../store/app-store.ts";
import { keepAutomation, useAutomations } from "../../store/automations.ts";
import { useTemplates } from "../../store/templates.ts";
import { confirmed, type MenuContent } from "../../ui/ActionMenu.tsx";
import { Avatar } from "../../ui/Avatar.tsx";
import { showToast } from "../../ui/Toast.tsx";
import { type AppGroup, type AppHolder, groupApps, usableBy } from "../connectors/connectors.ts";
import { whenText } from "./words.ts";

// Who does it: its department, the chief, or an assistant by its template's name; the lead's
// colour stands for a team.
export function useWho(task: AutomationTask): { name: string; colour: string } {
  const departments = useApp((state) => state.departments);
  const agents = useApp((state) => state.agents);
  const chiefId = useApp((state) => state.chiefId);
  const templates = useTemplates();
  if (task.kind === "chief") {
    const chief = chiefId === undefined ? undefined : agents[chiefId];
    return { name: nameOf(chief) ?? "The chief", colour: chief?.colour ?? "var(--text-3)" };
  }
  if (task.kind === "assistant") {
    const { agent } = task.request;
    const template =
      "profileId" in agent ? templates?.find((one) => one.id === agent.profileId) : undefined;
    return { name: template?.name ?? "Assistant", colour: "var(--text-3)" };
  }
  const department = departments[task.request.team.departmentId];
  if (department === undefined) return { name: "Removed department", colour: "var(--text-3)" };
  return {
    name: department.name,
    colour: agents[department.leadAgentId]?.colour ?? "var(--text-3)",
  };
}

export function WhoAvatar({ task, size = 26 }: { task: AutomationTask; size?: number }) {
  const who = useWho(task);
  return <Avatar name={who.name} colour={who.colour} size={size} />;
}

// Whoever reads each run first, so whose apps it can use: the assistant, the lead or the chief.
export function useHolder(
  who: AutomationTask["kind"],
  departmentId: string | undefined,
  harness: string | undefined,
): AppHolder | undefined {
  const departments = useApp((state) => state.departments);
  const agents = useApp((state) => state.agents);
  const chiefId = useApp((state) => state.chiefId);
  if (who === "chief") return chiefId === undefined ? undefined : agents[chiefId];
  if (who === "department") {
    const department = departmentId === undefined ? undefined : departments[departmentId];
    return department === undefined ? undefined : agents[department.leadAgentId];
  }
  return harness === undefined ? undefined : { id: "", settings: { harness } };
}

export const holderArgs = (task: AutomationTask) =>
  [
    task.kind,
    task.kind === "department" ? task.request.team.departmentId : undefined,
    task.kind === "assistant" && "settings" in task.request.agent
      ? task.request.agent.settings.harness
      : undefined,
  ] as const;

// The apps that holder can use, each once.
export function useAppsOf(holder: AppHolder | undefined): AppGroup[] {
  const connectors = useApp((state) => state.connectors);
  return holder === undefined ? [] : groupApps(usableBy(Object.values(connectors), holder));
}

// The When in words, naming the automation a chain follows.
export function useWhenText(automation: Pick<AutomationRecord, "trigger">): string {
  const all = useAutomations();
  return whenText(automation.trigger, (id) => all?.find((one) => one.id === id)?.name);
}

const errorText = (failure: unknown) =>
  failure instanceof Error ? failure.message : String(failure);

export async function turn(automation: AutomationRecord, enabled: boolean): Promise<void> {
  try {
    keepAutomation(await api.turnAutomation(automation.id, enabled));
  } catch (failure) {
    showToast(errorText(failure));
  }
}

export async function runNow(automation: AutomationRecord): Promise<void> {
  try {
    const run = await api.runAutomation(automation.id);
    showToast(
      run.status === "skipped"
        ? (run.reason ?? "It was skipped.")
        : `Run ${run.number} of ${automation.name} is starting.`,
    );
  } catch (failure) {
    showToast(errorText(failure));
  }
}

// The same actions for its "…" menu and its right-click menu (D-89).
export function automationMenu(automation: AutomationRecord, onPage: boolean): MenuContent {
  return {
    actions: [
      ...(onPage
        ? []
        : [
            { label: "Run now", icon: Play, run: () => runNow(automation) },
            {
              label: "Edit",
              icon: Pencil,
              run: () => navigate({ name: "new-automation", edit: automation.id }),
            },
          ]),
      {
        label: "Duplicate",
        icon: Copy,
        run: async () => {
          const { name, task, trigger, rules } = automation;
          const copy = await api.createAutomation({
            name: `${name} copy`,
            enabled: false,
            task,
            trigger,
            rules,
          });
          keepAutomation(copy);
          navigate({ name: "automation", automationId: copy.id });
        },
      },
      {
        label: automation.enabled ? "Turn off" : "Turn on",
        icon: Power,
        run: () => turn(automation, !automation.enabled),
      },
      confirmed(
        { label: "Delete", icon: Trash2 },
        {
          title: `Delete ${automation.name}?`,
          description:
            "It stops running. Its past runs stay in Tasks. A run in progress will finish.",
          confirmLabel: "Delete",
          run: async () => {
            await api.deleteAutomation(automation.id);
            if (onPage) navigate({ name: "automations" });
          },
        },
      ),
    ],
  };
}
