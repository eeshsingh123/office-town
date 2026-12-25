import type { DepartmentRecord, DraftPerson } from "@office-town/contract";
import { api } from "../../api/client.ts";
import { type DepartmentForm, formOfDraft, teamOf } from "../departments/team-form.ts";
import { powerSettings } from "./models.ts";
import type { ReadyPerson, ReadyTeam } from "./teams.ts";

// A ready-made team as the New department page edits it, each person on the best model at hand.
export async function readyForm(
  team: ReadyTeam,
  ready: string[],
  fallback: string,
  taken: readonly string[],
): Promise<DepartmentForm> {
  const power = await powerSettings(ready, fallback);
  const person = (one: ReadyPerson): DraftPerson => ({
    role: one.role,
    purpose: one.purpose,
    instructions: one.instructions,
    settings: power[one.power],
    modelGuessed: true,
  });
  let name = team.name;
  for (let count = 2; taken.includes(name); count += 1) name = `${team.name} ${count}`;
  const filled = formOfDraft({
    name,
    purpose: team.purpose,
    rules: team.rules,
    lead: person(team.lead),
    members: team.members.map(person),
  });
  return team.needsProject ? { ...filled, needsProject: true } : filled;
}

export const createFromForm = (
  form: DepartmentForm,
  workspaceIds: string[],
): Promise<DepartmentRecord> =>
  api.createDepartment({
    team: teamOf(form),
    workspaceIds,
    autonomy: form.autonomy,
    lead: {
      settings: form.lead.settings,
      ...(form.lead.profileId === undefined ? {} : { profileId: form.lead.profileId }),
    },
    purpose: form.purpose.trim(),
    rules: form.rules,
  });
