import type {
  ApprovedPiece,
  Autonomy,
  MilestoneText,
  PlanPiece,
  ProposedPiece,
  RoleSettings,
} from "@office-town/contract";
import { defaultLevel } from "../task/task-options.ts";

export interface DraftDepartment {
  name: string;
  purpose: string;
  lead: RoleSettings;
  workspaceId?: string;
  autonomy: Autonomy;
}

// `waitsOn` names other pieces by key.
export interface PlanRow {
  key: string;
  title: string;
  brief: string;
  waitsOn: string[];
  // With Milestones on: what the department's part gives the user (D-95). A draft kept from
  // before them has none.
  milestones?: MilestoneText[];
  // Without a workspace, the department's default.
  department:
    | { departmentId: string; workspaceId?: string | undefined }
    | { newDepartment: DraftDepartment };
}

// A new piece may build on it.
export interface KeptPiece {
  key: string;
  title: string;
}

export function toRows(pieces: readonly ProposedPiece[]): PlanRow[] {
  return pieces.map(({ key, title, brief, waitsOn, department, milestones }) => ({
    key,
    title,
    brief,
    waitsOn,
    milestones: milestones ?? [],
    department:
      "departmentId" in department
        ? department
        : { newDepartment: { ...department.newDepartment, autonomy: defaultLevel() } },
  }));
}

function reaches(
  rows: readonly PlanRow[],
  to: string,
  from: string,
  seen = new Set<string>(),
): boolean {
  if (to === from) return true;
  if (seen.has(to)) return false;
  seen.add(to);
  const row = rows.find((one) => one.key === to);
  return row?.waitsOn.some((key) => reaches(rows, key, from, seen)) ?? false;
}

export function wouldCycle(rows: readonly PlanRow[], from: string, to: string): boolean {
  return reaches(rows, to, from);
}

const newDepartmentNames = (rows: readonly PlanRow[]) =>
  rows.flatMap(({ department }) =>
    "newDepartment" in department ? [department.newDepartment.name.trim()] : [],
  );

// Mirrors the core's checks, so the user is not sent an answer the core refuses.
export function planProblem(
  rows: readonly PlanRow[],
  kept: readonly KeptPiece[] = [],
  departmentNames: readonly string[] = [],
): string | undefined {
  if (rows.length === 0) return "Add a part to approve the plan.";
  if (rows.some((row) => row.title.trim() === "" || row.brief.trim() === "")) {
    return "Every part needs a title and what to do.";
  }
  if (rows.some((row) => (row.milestones ?? []).some((one) => one.outcome.trim() === ""))) {
    return "Every milestone needs what the finished work should have, or remove it.";
  }
  const keys = rows.map((row) => row.key);
  if (keys.some((key, index) => keys.indexOf(key) !== index)) {
    return "Two parts are the same. Remove one and add it again.";
  }
  const known = new Set([...rows.map((row) => row.key), ...kept.map((piece) => piece.key)]);
  if (rows.some((row) => row.waitsOn.some((key) => !known.has(key)))) {
    return "A part waits on one that is no longer in the plan.";
  }
  if (rows.some((row) => row.waitsOn.some((key) => reaches(rows, key, row.key)))) {
    return "The parts wait on each other in a circle.";
  }
  for (const { department } of rows) {
    if (!("newDepartment" in department)) continue;
    const { name, workspaceId } = department.newDepartment;
    if (name.trim() === "") return "Name each new department to approve.";
    if (workspaceId === undefined) return `Choose a workspace for ${name.trim()} to approve.`;
  }
  const names = newDepartmentNames(rows);
  const twice = names.find((name, index) => names.indexOf(name) !== index);
  if (twice !== undefined) {
    return `${twice} is a new department, so it can take only one part of this plan. Give its other parts to other departments.`;
  }
  const taken = names.find((name) => departmentNames.includes(name));
  if (taken !== undefined) return `A department called ${taken} exists already.`;
  return undefined;
}

// Call only once `planProblem` finds nothing.
export function toApproved(rows: readonly PlanRow[]): ApprovedPiece[] {
  return rows.map(({ key, title, brief, waitsOn, department, milestones = [] }) => {
    const shared = {
      key,
      title: title.trim(),
      brief: brief.trim(),
      waitsOn,
      ...(milestones.length === 0
        ? {}
        : {
            milestones: milestones.map((one) => ({
              outcome: one.outcome.trim(),
              see: one.see.trim(),
            })),
          }),
    };
    if ("departmentId" in department) return { ...shared, department };
    const { name, purpose, lead, workspaceId, autonomy } = department.newDepartment;
    return {
      ...shared,
      department: {
        newDepartment: {
          name: name.trim(),
          purpose,
          lead,
          workspaceId: workspaceId ?? "",
          autonomy,
        },
      },
    };
  });
}

interface Placed {
  name: string;
  autonomy: Autonomy;
}

function placedOf(row: PlanRow, departments: Record<string, Placed>): Placed | undefined {
  const { department } = row;
  return "departmentId" in department
    ? departments[department.departmentId]
    : department.newDepartment;
}

// Only file edits are guarded: on Full a command can change upstream folders, on Bypass anything can.
export function guardWarnings(
  rows: readonly PlanRow[],
  departments: Record<string, Placed>,
): string[] {
  return rows.flatMap((row) => {
    const placed = placedOf(row, departments);
    if (placed === undefined || row.waitsOn.length === 0) return [];
    if (placed.autonomy !== "full" && placed.autonomy !== "bypass") return [];
    const upstream = row.waitsOn.flatMap((key) => {
      const before = rows.find((one) => one.key === key);
      const name = before === undefined ? undefined : placedOf(before, departments)?.name;
      return name === undefined || name === placed.name ? [] : [`${name}'s`];
    });
    if (upstream.length === 0) return [];
    const folders = `${[...new Set(upstream)].join(" or ")} folder`;
    return placed.autonomy === "bypass"
      ? [
          `${placed.name} has no safety checks, so it can change files in ${folders} without asking.`,
        ]
      : [
          `${placed.name} is on Auto, so its commands can change files in ${folders} without asking.`,
        ];
  });
}

interface PlanChanges {
  removed: PlanPiece[];
  added: ProposedPiece[];
  changed: ProposedPiece[];
  doneUnchanged: number;
}

const departmentKey = (department: ProposedPiece["department"]) =>
  "departmentId" in department
    ? `${department.departmentId}@${department.workspaceId ?? ""}`
    : `new:${department.newDepartment.name}`;

// The pieces it drops, adds and changes.
export function planChanges(current: readonly PlanPiece[], proposed: readonly ProposedPiece[]) {
  const live = current.filter((piece) => piece.status !== "dropped");
  const keyOf = new Map(live.map((piece) => [piece.id, piece.key]));
  const byKey = new Map(live.map((piece) => [piece.key, piece]));
  const keys = new Set(proposed.map((piece) => piece.key));
  const changes: PlanChanges = {
    removed: live.filter(
      (piece) => !keys.has(piece.key) && piece.status !== "done" && piece.status !== "working",
    ),
    added: proposed.filter((piece) => !byKey.has(piece.key)),
    changed: proposed.filter((piece) => {
      const before = byKey.get(piece.key);
      if (before === undefined) return false;
      const waits = before.waitsOn.map((id) => keyOf.get(id) ?? id).sort();
      return (
        before.title !== piece.title ||
        before.brief !== piece.brief ||
        waits.join() !== [...piece.waitsOn].sort().join() ||
        (before.departmentId === undefined
          ? `new:${before.newDepartment?.name}`
          : `${before.departmentId}@${before.workspaceId ?? ""}`) !==
          departmentKey(piece.department)
      );
    }),
    doneUnchanged: live.filter((piece) => piece.status === "done" && !keys.has(piece.key)).length,
  };
  return changes;
}
