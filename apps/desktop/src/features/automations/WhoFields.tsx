import type { ProfileRecord, RoleSettings } from "@office-town/contract";
import { LayoutTemplate } from "lucide-react";
import { nameOf } from "../../store/agent-names.ts";
import { navigate, useApp } from "../../store/app-store.ts";
import { useTemplates } from "../../store/templates.ts";
import { defaultWorkspace, useWorkspaces } from "../../store/workspaces.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { Button } from "../../ui/Button.tsx";
import { useBypassGate } from "../../ui/BypassDialog.tsx";
import { OptionRows } from "../../ui/Choice.tsx";
import form from "../../ui/Form.module.css";
import { useChief } from "../chief/use-chief.ts";
import { AskChip } from "../new-task/AskChip.tsx";
import {
  DEFAULT_CHOICES,
  type HarnessChoices,
  keepChoices,
  loadRemembered,
} from "../new-task/choices.ts";
import { ModelChip } from "../new-task/ModelChip.tsx";
import { GoneModelNote, useGoneModel } from "../profiles/GoneModel.tsx";
import { useDefaultLevel } from "../task/task-options.ts";
import { WorkspacePicker } from "../workspaces/WorkspacePicker.tsx";
import { Dropdown } from "./Dropdown.tsx";
import styles from "./Setup.module.css";
import { departmentWorkspaceOf, settingsOf, type TaskForm, type WhoKind } from "./task-form.ts";

type Set = (change: Partial<TaskForm>) => void;

const NO_TEMPLATE = "~none";

const choicesOf = (saved: HarnessChoices | undefined): HarnessChoices => {
  if (saved === undefined) return DEFAULT_CHOICES;
  const { autonomy: _, ...choices } = saved;
  return choices;
};

function DepartmentFields({ value, set }: { value: TaskForm; set: Set }) {
  const departments = useApp((state) => state.departments);
  const agents = useApp((state) => state.agents);
  const workspaces = useWorkspaces() ?? [];
  const department = value.departmentId === undefined ? undefined : departments[value.departmentId];
  const sorted = Object.values(departments).toSorted((a, b) => a.name.localeCompare(b.name));
  return (
    <div className={styles.fieldPair}>
      <div className={form.field}>
        <span className={form.label}>Department</span>
        <Dropdown
          label="Department"
          value={value.departmentId}
          options={sorted.map((each) => {
            const lead = agents[each.leadAgentId];
            return {
              value: each.id,
              label: each.name,
              description: lead === undefined ? undefined : `Lead ${nameOf(lead)}`,
              icon: <Avatar name={each.name} colour={lead?.colour ?? "var(--text-3)"} size={18} />,
            };
          })}
          onChange={(departmentId) => set({ departmentId, departmentWorkspaceId: undefined })}
        />
      </div>
      {department === undefined ? null : (
        <div className={form.field}>
          <span className={form.label}>Workspace</span>
          <Dropdown
            label="Workspace"
            value={departmentWorkspaceOf(department, value.departmentWorkspaceId)}
            options={department.workspaceIds.flatMap((id) => {
              const workspace = workspaces.find((each) => each.id === id);
              return workspace === undefined ? [] : [{ value: id, label: workspace.name }];
            })}
            onChange={(departmentWorkspaceId) => set({ departmentWorkspaceId })}
          />
        </div>
      )}
    </div>
  );
}

function AssistantFields({ value, set }: { value: TaskForm; set: Set }) {
  const harnesses = useApp((state) => state.harnesses);
  const workspaces = useWorkspaces() ?? [];
  const templates = useTemplates() ?? [];
  const defaultLevel = useDefaultLevel();
  const level = value.level ?? defaultLevel;
  const gate = useBypassGate(level, (next) => set({ level: next }), "this assistant");
  const settings = settingsOf(value, harnesses);
  const gone = useGoneModel(settings === undefined ? [] : [settings]);
  // A template fills in the AI; its notes come with it through its id.
  const pickTemplate = (template: ProfileRecord | undefined) => {
    if (template === undefined) {
      set({ profileId: undefined });
      return;
    }
    const { harness, environment, model, effort } = template.settings;
    const { recentModels } = choicesOf(loadRemembered().byHarness[harness]);
    set({
      profileId: template.id,
      harness,
      choices: {
        environment,
        recentModels,
        ...(model === undefined ? {} : { model }),
        ...(effort === undefined ? {} : { effort }),
      },
    });
  };
  const changeSettings = (next: RoleSettings) => {
    if (settings !== undefined && next.harness !== settings.harness) {
      keepChoices(settings.harness, value.choices);
      set({ harness: next.harness, choices: choicesOf(loadRemembered().byHarness[next.harness]) });
      return;
    }
    set({
      choices: {
        environment: next.environment,
        recentModels: value.choices.recentModels,
        ...(next.model === undefined ? {} : { model: next.model }),
        ...(next.effort === undefined ? {} : { effort: next.effort }),
      },
    });
  };
  return (
    <>
      <div className={styles.fieldPair}>
        <div className={form.field}>
          <span className={form.label}>Model</span>
          {settings === undefined ? (
            <span className={form.hint}>Set up a provider first.</span>
          ) : (
            <ModelChip
              value={settings}
              recent={value.choices.recentModels}
              onChange={changeSettings}
              triggerClassName={styles.select}
            />
          )}
        </div>
        <div className={form.field}>
          <span className={form.label}>Workspace</span>
          <WorkspacePicker
            value={defaultWorkspace(workspaces, value.workspaceId)?.id}
            onChange={(workspaceId) => set({ workspaceId })}
            chipClassName={styles.select}
          />
        </div>
      </div>
      <div className={styles.fieldPair}>
        {templates.length === 0 ? null : (
          <div className={form.field}>
            <span className={form.label}>Template</span>
            <Dropdown
              label="Template"
              value={value.profileId ?? NO_TEMPLATE}
              options={[
                { value: NO_TEMPLATE, label: "None" },
                ...templates.map((template) => ({
                  value: template.id,
                  label: template.name,
                  description: template.role,
                  icon: <LayoutTemplate size={14} aria-hidden />,
                })),
              ]}
              onChange={(id) => pickTemplate(templates.find((template) => template.id === id))}
            />
          </div>
        )}
        <div className={form.field}>
          <span className={form.label}>Permissions</span>
          <AskChip value={level} onChoose={gate.choose} triggerClassName={styles.select} />
        </div>
      </div>
      <GoneModelNote gone={gone} />
      {gate.confirm}
    </>
  );
}

// Who does each run: a department, an assistant or the chief, each with only its own fields.
export function WhoFields({ value, onChange }: { value: TaskForm; onChange: Set }) {
  const departments = useApp((state) => state.departments);
  const chief = useChief();
  const hasDepartments = Object.keys(departments).length > 0;
  const pick = (who: WhoKind) => {
    if (who !== "department" || value.departmentId !== undefined) {
      onChange({ who });
      return;
    }
    const first = Object.values(departments).toSorted((a, b) => a.name.localeCompare(b.name))[0];
    onChange({ who, departmentId: first?.id });
  };
  return (
    <>
      <div className={styles.threeUp}>
        <OptionRows
          name="who"
          label="Who does it"
          value={value.who}
          onChange={pick}
          options={[
            {
              value: "department",
              title: "A department",
              description: hasDepartments
                ? "Its lead plans the work and hands out parts."
                : "Make a department first.",
              disabled: !hasDepartments,
            },
            { value: "assistant", title: "An assistant", description: "One agent does it alone." },
            {
              value: "chief",
              title: nameOf(chief?.record) ?? "The chief",
              description: "Picks the departments for each run.",
              disabled: chief === undefined,
            },
          ]}
        />
      </div>
      {value.who === "department" ? <DepartmentFields value={value} set={onChange} /> : null}
      {value.who === "assistant" ? <AssistantFields value={value} set={onChange} /> : null}
      {value.who === "chief" && chief === undefined ? (
        <div className={form.row}>
          <span className={form.hint}>There is no chief yet.</span>
          <Button onClick={() => navigate({ name: "chief" })}>Add a chief</Button>
        </div>
      ) : null}
    </>
  );
}
