import type { DraftReason, RoleSettings } from "@office-town/contract";
import type { DraftChange } from "../drafts/DraftHistory.tsx";
import { effortLabel } from "../profiles/model-name.ts";
import { baseRole, type DepartmentForm, groupOf, type PersonForm } from "./team-form.ts";

// One person before and after a change; either side is missing when they were added or removed.
export type PersonPair = [PersonForm | undefined, PersonForm | undefined];

const sameRole = (a: PersonForm, b: PersonForm) =>
  baseRole(a.role).toLowerCase() === baseRole(b.role).toLowerCase();

// The same agent, else the same row, else a new row in the same role: a draft makes new rows.
export function pairUp(before: readonly PersonForm[], after: readonly PersonForm[]): PersonPair[] {
  const left = [...before];
  const take = (test: (one: PersonForm) => boolean) => {
    const index = left.findIndex(test);
    return index === -1 ? undefined : left.splice(index, 1)[0];
  };
  const pairs: PersonPair[] = after.map((one) => [
    (one.agentId === undefined ? undefined : take((old) => old.agentId === one.agentId)) ??
      take((old) => old.key === one.key) ??
      (one.agentId === undefined
        ? take((old) => old.agentId === undefined && sameRole(old, one))
        : undefined),
    one,
  ]);
  return [...pairs, ...left.map((one): PersonPair => [one, undefined])];
}

const sameModel = (a: RoleSettings, b: RoleSettings) =>
  a.harness === b.harness && (a.model ?? "") === (b.model ?? "");

const roleName = (person: PersonForm) => person.role.trim() || "New member";

// Each thing that differs about one person, in words.
export function personChanges(
  before: PersonForm,
  after: PersonForm,
  modelOf: (settings: RoleSettings) => string,
): string[] {
  const name = roleName(after);
  const lines: string[] = [];
  if (before.role.trim() !== after.role.trim()) lines.push(`${roleName(before)} is now ${name}`);
  if (!sameModel(before.settings, after.settings)) {
    lines.push(
      `${name} now uses ${modelOf(after.settings)} instead of ${modelOf(before.settings)}`,
    );
  } else if (before.settings.effort !== after.settings.effort) {
    const effort = after.settings.effort;
    lines.push(
      effort === undefined
        ? `${name} now uses the model's own effort`
        : `${name} now works at ${effortLabel(effort).toLowerCase()} effort`,
    );
  }
  if (groupOf(before) !== groupOf(after)) {
    const group = groupOf(after);
    lines.push(
      group === undefined ? `${name} is no longer in a group` : `${name} moves to ${group}`,
    );
  }
  if (before.purpose.trim() !== after.purpose.trim()) {
    lines.push(`${name} has a new job: ${after.purpose.trim() || "none given"}`);
  }
  if (before.instructions.trim() !== after.instructions.trim()) {
    lines.push(`${name} has new instructions`);
  }
  return lines;
}

function reasonFor(reasons: readonly DraftReason[], ...people: (PersonForm | undefined)[]) {
  const roles = people.flatMap((one) =>
    one === undefined ? [] : [baseRole(one.role).toLowerCase()],
  );
  return reasons.find((one) => roles.includes(baseRole(one.role).toLowerCase()))?.reason;
}

// What a request changed in one department; the model's reasons go beside the change they explain.
export function departmentChanges(
  before: DepartmentForm,
  after: DepartmentForm,
  reasons: readonly DraftReason[],
  modelOf: (settings: RoleSettings) => string,
): DraftChange[] {
  const changes: DraftChange[] = [];
  const changed = (text: string, reason?: string) =>
    changes.push({ kind: "changed", text, ...(reason === undefined ? {} : { reason }) });
  if (before.name.trim() !== after.name.trim()) {
    changed(`The department is now called ${after.name.trim()}`);
  }
  if (before.purpose.trim() !== after.purpose.trim()) changed("What it does has changed");
  if (before.rules.trim() !== after.rules.trim()) changed("The team rules have changed");
  const people: PersonPair[] = [
    [before.lead, after.lead],
    ...pairUp(before.members, after.members),
  ];
  for (const [old, now] of people) {
    const reason = reasonFor(reasons, now, old);
    const why = reason === undefined ? {} : { reason };
    if (old === undefined && now !== undefined) {
      const group = groupOf(now);
      changes.push({
        kind: "added",
        text: group === undefined ? roleName(now) : `${roleName(now)}, in ${group}`,
        ...why,
      });
    } else if (now === undefined && old !== undefined) {
      changes.push({ kind: "removed", text: roleName(old), ...why });
    } else if (old !== undefined && now !== undefined) {
      for (const [index, text] of personChanges(old, now, modelOf).entries()) {
        changed(text, index === 0 ? reason : undefined);
      }
    }
  }
  return changes;
}

// Several departments drafted at once; one added or removed as a whole is one change.
export function draftChanges(
  before: readonly DepartmentForm[],
  after: readonly DepartmentForm[],
  reasons: readonly DraftReason[],
  modelOf: (settings: RoleSettings) => string,
): DraftChange[] {
  const count = Math.max(before.length, after.length);
  return Array.from({ length: count }, (_, index): DraftChange[] => {
    const old = before[index];
    const now = after[index];
    if (old === undefined && now !== undefined) {
      return [{ kind: "added", text: `The ${now.name.trim() || "new"} department` }];
    }
    if (now === undefined && old !== undefined) {
      return [{ kind: "removed", text: `The ${old.name.trim() || "new"} department` }];
    }
    return old === undefined || now === undefined
      ? []
      : departmentChanges(old, now, reasons, modelOf);
  }).flat();
}
