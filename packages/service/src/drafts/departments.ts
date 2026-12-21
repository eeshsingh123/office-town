import type {
  AgentRecord,
  DepartmentDraft,
  DepartmentDraftReply,
  DepartmentDraftRequest,
  DraftPerson,
  HarnessModel,
  RoleSettings,
} from "@office-town/contract";
import { z } from "zod";
import { freeName } from "../agents/agents.ts";
import { RecordNotFoundError, type Store } from "../store/store.ts";
import { describeChoices, type HarnessChoices } from "../team/briefs.ts";
import type { TeamContext } from "../team/members.ts";
import { harnessChoices } from "../team/team-tasks.ts";
import { type StepNames, stepsAsk } from "./progress.ts";
import { askForJson } from "./run.ts";
import {
  ASKING,
  asked,
  requestOf,
  type WrittenPerson,
  writtenPersonSchema,
  writtenReplyShape,
} from "./written.ts";

const writtenDepartmentsSchema = z.object({
  ...writtenReplyShape,
  reasons: z
    .array(z.object({ role: z.string().default(""), reason: z.string().default("") }))
    .default([]),
  outline: z.boolean().default(false),
  departments: z
    .array(
      z.object({
        name: z.string().trim().min(1),
        purpose: z.string().default(""),
        rules: z.string().default(""),
        lead: writtenPersonSchema,
        members: z.array(writtenPersonSchema).default([]),
      }),
    )
    .default([]),
});

const PERSON = `{"role":"...","purpose":"...","group":"...","instructions":"...","harness":"...","model":"...","effort":"...","model_from_user":false,"agent_id":"..."}`;

// A new team is written in these steps; the outline stops after the fourth (D-157).
const NEW_TEAM_STEPS: readonly StepNames[] = [
  { todo: "Understand the goal", now: "Understanding the goal", done: "Understood the goal" },
  { todo: "Group the team", now: "Grouping the team", done: "Grouped the team" },
  { todo: "Choose roles", now: "Choosing roles", done: "Chose roles" },
  { todo: "Set models", now: "Setting models", done: "Set models" },
  { todo: "Write instructions", now: "Writing instructions", done: "Wrote instructions" },
];
const OUTLINE_STEPS = NEW_TEAM_STEPS.slice(0, 4);
const CHANGE_STEPS: readonly StepNames[] = [
  { todo: "Understand the change", now: "Understanding the change", done: "Understood the change" },
  { todo: "Make the change", now: "Making the change", done: "Made the change" },
];

// Bigger teams stop at the outline, so the user checks groups and roles first (D-157).
const OUTLINE_FROM = 6;

function personOf(agent: AgentRecord): DraftPerson {
  const { harness, environment, model, effort, instructions } = agent.settings;
  return {
    role: agent.role ?? "Member",
    purpose: agent.purpose ?? "",
    instructions: instructions ?? "",
    settings: {
      harness,
      environment,
      ...(model === undefined ? {} : { model }),
      ...(effort === undefined ? {} : { effort }),
    },
    ...(agent.group === undefined ? {} : { group: agent.group }),
    agentId: agent.id,
  };
}

// The department as it is now, to change in words.
function draftOfDepartment({ store }: TeamContext, departmentId: string): DepartmentDraft {
  const department = store.getDepartment(departmentId);
  if (department === undefined) throw new RecordNotFoundError("department");
  const members = store.listMembers(departmentId);
  const lead = members.find((member) => member.id === department.leadAgentId);
  if (lead === undefined) throw new RecordNotFoundError("agent");
  const { agentId: _, group: __, ...leadPerson } = personOf(lead);
  return {
    departmentId,
    name: department.name,
    purpose: department.purpose ?? "",
    rules: department.rules ?? "",
    lead: leadPerson,
    members: members.filter((member) => member.id !== lead.id).map(personOf),
  };
}

function stepsFor(request: DepartmentDraftRequest, drafted: boolean): readonly StepNames[] {
  if (drafted && request.outline !== true) return CHANGE_STEPS;
  return request.outline === true ? OUTLINE_STEPS : NEW_TEAM_STEPS;
}

function promptFor(
  request: DepartmentDraftRequest,
  current: DepartmentDraft[] | undefined,
  choices: HarnessChoices[],
  steps: readonly StepNames[],
): string {
  const own = choices.find((known) => known.harness.harness === request.drafter.harness);
  const defaults = defaultEfforts(own?.models ?? []);
  const defaultLine =
    defaults.length === 0
      ? "the default model takes none"
      : `for the default model: ${defaults.join(", ")}`;
  const changing = current?.some((draft) => draft.departmentId !== undefined)
    ? "\n- You are changing a department that exists. Keep agent_id on every member who stays; leave it out for new members."
    : "";
  const outline =
    request.outline === true
      ? `\n- If the team has ${OUTLINE_FROM} or more people, stop after step 4: write every instructions as "" and set outline to true, so the user can check the groups and roles first. Otherwise write the instructions too and set outline to false.`
      : "\n- outline is false.";
  const draft =
    current === undefined
      ? ""
      : `\n\nThe current draft; change only what the change below asks, and keep everything else exactly as it is:\n${JSON.stringify(current)}`;
  const previous =
    request.previous === undefined
      ? ""
      : `\n\nThe version before the current draft, for when the user asks to undo or go back:\n${JSON.stringify(request.previous)}`;
  return `You help a user of Office Town set up departments: teams of AI agents. Each department has one lead, who splits every task among the members. Members may sit in groups, sections of the team such as "Engineering"; the lead still hands out all the work, so a group has no lead of its own. Each person runs on a harness (an AI app) with a model and an effort.

${stepsAsk(steps)} The JSON object:
{"questions":[{"question":"...","options":["..."]}],"suggestions":["..."],"reasons":[{"role":"...","reason":"..."}],"outline":false,"departments":[{"name":"...","purpose":"...","rules":"...","lead":PERSON,"members":[PERSON]}]}
PERSON is ${PERSON}

- Keep every detail the user gave: how many people, who leads, roles, models, tone.
- name: a short team name. purpose: one or two lines on what the department does. rules: rules every member follows, one short point per line, only if the user gave some or they plainly follow from the work; else "".
- group: give members groups when the team has ${OUTLINE_FROM} or more people or the user asks for them: a short plain name, the same for everyone in that section. Else "". The lead has no group.
- role: a short job title. People who do the same job share the exact same role, without numbers ("Developer" twice, not "Developer 1" and "Developer 2"). purpose: one line on what they do. instructions: 3 to 6 short points addressed to them, one per line: how they work, what to avoid, what to hand back. The lead's instructions say how to split the work and what to check before handing it back.
- Models: when the user names a model or a kind of model for someone (such as "Opus" or "free models for routine work"), pick it from the list below and set model_from_user to true. Otherwise leave harness and model as "" and model_from_user false: that person uses the user's default model. Never pick a model the user did not ask for. A person in the current draft keeps its harness, model and effort unless the change is about them; write them back with model_from_user true.
- effort: always set it, from the efforts the model lists (${defaultLine}): high for the lead and for hard work such as design, planning and review, medium for everyday work, low for simple lookups.
- reasons: for a person you add, change or remove in this request, one short line on why, only when the request does not already say why. Never write "as you asked". [] when there is nothing to add.${outline}
- Write more than one department only when the user asks for more than one.${changing}
${ASKING}

Harnesses and models:
${describeChoices(choices)}${draft}${previous}

${requestOf(request.notes, request.applied, current !== undefined)}`;
}

// What the AI app runs with nothing picked: Claude Code lists it as "default"; for one that does
// not say, the efforts most of its models share.
function defaultEfforts(models: readonly HarnessModel[]): readonly string[] {
  const listed = models.find((model) => model.id === "default");
  if (listed !== undefined) return listed.efforts;
  const thinking = models.filter((model) => model.efforts.length > 0);
  const shared = (effort: string) =>
    thinking.filter((model) => model.efforts.includes(effort)).length * 2 >= thinking.length;
  return [...new Set(thinking.flatMap((model) => model.efforts))].filter(shared);
}

// A model the user named, else the user's default model on the drafter's AI app; never a model
// the drafter chose on its own (D-157). Effort is always set where the model takes one.
function teamSettingsOf(
  written: WrittenPerson,
  choices: HarnessChoices[],
  drafter: RoleSettings,
): { settings: RoleSettings; modelGuessed: boolean } {
  const named = written.model_from_user === true;
  const own = choices.find((known) => known.harness.harness === drafter.harness);
  const choice =
    (named && choices.find((known) => known.harness.harness === written.harness)) || own;
  const model = named ? choice?.models.find((known) => known.id === written.model) : undefined;
  const harness =
    model === undefined ? drafter.harness : (choice?.harness.harness ?? drafter.harness);
  const efforts = model?.efforts ?? defaultEfforts(own?.models ?? []);
  // An effort the model does not take becomes medium, or the middle one where there is none.
  const effort = efforts.includes(written.effort ?? "")
    ? written.effort
    : (efforts.find((one) => one === "medium") ?? efforts[Math.floor((efforts.length - 1) / 2)]);
  return {
    settings: {
      harness,
      environment: drafter.environment,
      ...(model === undefined ? {} : { model: model.id }),
      ...(effort === undefined ? {} : { effort }),
    },
    modelGuessed: model === undefined,
  };
}

type Namer = (role: string) => string;

// New people are named here, so the changes card shows who joins. A redraft keeps the name a
// role had, so refining the words never renames anyone (D-170).
function namerFor(store: Store, current: DepartmentDraft[] | undefined): Namer {
  const earlier = new Map<string, string[]>();
  for (const draft of current ?? []) {
    for (const person of [draft.lead, ...draft.members]) {
      if (person.agentId !== undefined || person.name === undefined) continue;
      const key = person.role.trim().toLowerCase();
      earlier.set(key, [...(earlier.get(key) ?? []), person.name]);
    }
  }
  const used = new Set<string>();
  return (role) => {
    const again = earlier
      .get(role.trim().toLowerCase())
      ?.find((name) => !used.has(name.toLowerCase()));
    const name = again ?? freeName(store, undefined, used).displayName;
    used.add(name.toLowerCase());
    return name;
  };
}

function toDraft(
  written: z.infer<typeof writtenDepartmentsSchema>["departments"][number],
  base: DepartmentDraft | undefined,
  members: AgentRecord[],
  choices: HarnessChoices[],
  drafter: RoleSettings,
  nameOf: Namer,
): DepartmentDraft {
  // A kept member keeps what the drafter left alone, so a change elsewhere never resets it.
  const keptOf = (one: WrittenPerson) =>
    base?.members.find((each) => each.agentId === one.agent_id);
  // An existing department keeps its lead, so only a new one names it.
  const person = (one: WrittenPerson, keepable: boolean, named = true): DraftPerson => {
    const kept = keepable ? members.find((member) => member.id === one.agent_id) : undefined;
    const group = one.group?.trim();
    const settings = teamSettingsOf(one, choices, drafter);
    const before = kept === undefined ? undefined : keptOf(one);
    const unchanged = before !== undefined && one.model_from_user !== true;
    return {
      role: one.role,
      ...(kept === undefined && named ? { name: nameOf(one.role) } : {}),
      purpose: one.purpose.trim(),
      instructions: one.instructions.trim(),
      ...(unchanged ? { settings: before.settings } : settings),
      ...(keepable && group ? { group } : {}),
      ...(kept === undefined ? {} : { agentId: kept.id }),
    };
  };
  return {
    ...(base?.departmentId === undefined ? {} : { departmentId: base.departmentId }),
    name: written.name,
    purpose: written.purpose.trim(),
    rules: written.rules.trim(),
    lead: person(written.lead, false, base?.departmentId === undefined),
    members: written.members.map((member) => person(member, true)),
  };
}

export async function draftDepartments(
  context: TeamContext,
  request: DepartmentDraftRequest,
): Promise<DepartmentDraftReply> {
  const current =
    request.current ??
    (request.departmentId === undefined
      ? undefined
      : [draftOfDepartment(context, request.departmentId)]);
  const choices = await harnessChoices(context, request.drafter.environment);
  const steps = stepsFor(request, current !== undefined);
  const written = await askForJson(
    context,
    request.drafter,
    promptFor(request, current, choices, steps),
    writtenDepartmentsSchema,
    [],
    [],
    request.draftId === undefined ? undefined : { draftId: request.draftId, steps },
  );
  // Kept members must be workers of the department being changed, never anyone else.
  const changing = current?.find((draft) => draft.departmentId !== undefined);
  const department =
    changing?.departmentId === undefined
      ? undefined
      : context.store.getDepartment(changing.departmentId);
  const members =
    department === undefined
      ? []
      : context.store
          .listMembers(department.id)
          .filter((member) => member.id !== department.leadAgentId);
  const nameOf = namerFor(context.store, current);
  const departments = written.departments.map((each, index) =>
    toDraft(each, index === 0 ? changing : undefined, members, choices, request.drafter, nameOf),
  );
  const people = departments.reduce((sum, one) => sum + one.members.length + 1, 0);
  const reasons = written.reasons.flatMap(({ role, reason }) =>
    role.trim() === "" || reason.trim() === ""
      ? []
      : [{ role: role.trim(), reason: reason.trim() }],
  );
  return {
    ...asked(written),
    departments,
    ...(reasons.length === 0 ? {} : { reasons }),
    ...(request.outline === true && written.outline && people >= OUTLINE_FROM
      ? { outline: true }
      : {}),
  };
}
