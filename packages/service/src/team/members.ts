import type {
  AgentRecord,
  AgentSettings,
  DepartmentRecord,
  LeadRole,
  Team,
  TeamRole,
} from "@office-town/contract";
import { shownName } from "@office-town/contract";
import { freeIdentity } from "../agents/agents.ts";
import { reachableApps } from "../connectors/access.ts";
import type { HarnessSessionFactory, SessionRegistry } from "../registry/session-registry.ts";
import { RecordNotFoundError, type Store } from "../store/store.ts";
import type { CachedCatalogs } from "./catalogs.ts";

// Ids of the core's own approvals that only decide how the work goes, so an automation on Auto
// can tell them from a permission (D-126).
export const CORE_ASKS = { stop: "stop-", change: "change-", handover: "handover-" } as const;

export interface TeamContext {
  store: Store;
  registry: SessionRegistry;
  readCatalog: CachedCatalogs;
  // Where workers' worktrees live, apart from the user's folders.
  dataFolder: string;
  // For a one-off run that is no agent's work, such as a draft.
  createSession: HarnessSessionFactory;
}

export class DepartmentBusyError extends Error {
  constructor(name: string) {
    super(`${name} is already working on a goal. Stop it, or wait for it to finish.`);
    this.name = "DepartmentBusyError";
  }
}

export class TeamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TeamError";
  }
}

interface TeamChange {
  added: AgentRecord[];
  removed: AgentRecord[];
  // Kept members whose role, purpose or settings changed.
  updated: AgentRecord[];
}

// The same settings in any key order give the same text.
const canonical = (value: unknown) =>
  JSON.stringify(value, (_, inner: unknown) =>
    inner !== null && typeof inner === "object" && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => a.localeCompare(b)))
      : inner,
  );

// Team rows carry harness settings only, so a kept member keeps its instructions and lowered level.
function ownOf({ settings: { instructions, autonomy } }: Pick<AgentRecord, "settings">) {
  return {
    ...(instructions === undefined ? {} : { instructions }),
    ...(autonomy === undefined ? {} : { autonomy }),
  };
}

// Given instructions replace the agent's own notes; an empty text clears them.
function withInstructions(
  settings: AgentSettings,
  instructions: string | undefined,
): AgentSettings {
  if (instructions === undefined) return settings;
  const { instructions: _, ...rest } = settings;
  return instructions.trim() === "" ? rest : { ...rest, instructions: instructions.trim() };
}

function workersOf(store: Store, department: DepartmentRecord): AgentRecord[] {
  return store.listMembers(department.id).filter((member) => member.id !== department.leadAgentId);
}

// Checked before anything is written, so a team that cannot be applied changes nothing.
export function checkTeam(
  store: Store,
  department: DepartmentRecord | undefined,
  team: Team,
): void {
  // Names tell departments apart on every list, so no two share one.
  const name = team.name.trim().toLowerCase();
  const taken = store
    .listDepartments()
    .some((other) => other.id !== department?.id && other.name.trim().toLowerCase() === name);
  if (taken) throw new TeamError(`A department named "${team.name.trim()}" already exists.`);
  const workers = department === undefined ? [] : workersOf(store, department);
  for (const role of team.roles) {
    if (role.profileId !== undefined && store.getProfile(role.profileId) === undefined) {
      throw new RecordNotFoundError("profile");
    }
    if (role.agentId !== undefined && !workers.some((worker) => worker.id === role.agentId)) {
      throw new TeamError("A kept role names an agent that is not in this department.");
    }
    if (role.agentId === undefined && role.settings === undefined && role.profileId === undefined) {
      throw new TeamError(`The role "${role.role}" has no settings.`);
    }
  }
}

function addMember(store: Store, departmentId: string, role: TeamRole): AgentRecord {
  const profile = role.profileId === undefined ? undefined : store.getProfile(role.profileId);
  const identity = freeIdentity(store, role.name ?? role.role);
  // A row filled in from a template keeps the template's notes and level beside its own settings.
  const settings =
    role.settings === undefined
      ? profile?.settings
      : {
          ...(profile === undefined ? {} : ownOf({ settings: profile.settings })),
          ...role.settings,
        };
  if (settings === undefined) throw new TeamError(`The role "${role.role}" has no settings.`);
  return store.createAgent({
    name: identity.name,
    ...(identity.displayName === undefined ? {} : { displayName: identity.displayName }),
    colour: profile?.colour ?? identity.colour,
    role: role.role,
    purpose: role.purpose,
    ...(role.group === undefined ? {} : { group: role.group }),
    departmentId,
    ...(profile === undefined ? {} : { profileId: profile.id }),
    settings: withInstructions(settings, role.instructions),
  });
}

// Call checkTeam first.
export function applyTeam(store: Store, department: DepartmentRecord, team: Team): TeamChange {
  const members = workersOf(store, department);
  const kept = new Set(team.roles.flatMap((role) => role.agentId ?? []));
  const added: AgentRecord[] = [];
  const updated: AgentRecord[] = [];
  for (const role of team.roles) {
    if (role.agentId === undefined) {
      added.push(addMember(store, department.id, role));
      continue;
    }
    const member = members.find((known) => known.id === role.agentId);
    if (member === undefined) continue;
    // Which template it was made from stays known, so the template can count its agents.
    const linked = role.profileId ?? member.profileId;
    const after = store.updateAgent(member.id, {
      role: role.role,
      purpose: role.purpose,
      ...(role.group === undefined ? {} : { group: role.group }),
      departmentId: department.id,
      settings: withInstructions(
        role.settings === undefined ? member.settings : { ...ownOf(member), ...role.settings },
        role.instructions,
      ),
      ...(linked === undefined ? {} : { profileId: linked }),
    });
    const same =
      after.role === member.role &&
      after.purpose === member.purpose &&
      after.group === member.group &&
      after.profileId === member.profileId &&
      canonical(after.settings) === canonical(member.settings);
    if (!same) updated.push(after);
  }
  const removed = members.filter((member) => !kept.has(member.id));
  for (const member of removed) {
    // An assistant belongs to no department, so it keeps no section of one either.
    const { departmentId: _, group: __, ...rest } = member;
    store.updateAgent(member.id, rest);
  }
  return { added, removed, updated };
}

// The lead's own row: its name in the team, what it does, its notes and its AI.
export function applyLead(store: Store, department: DepartmentRecord, lead: LeadRole): void {
  const agent = store.getAgent(department.leadAgentId);
  if (agent === undefined) throw new RecordNotFoundError("agent");
  store.updateAgent(agent.id, {
    ...agent,
    role: lead.role,
    purpose: lead.purpose,
    settings: withInstructions(
      lead.settings === undefined ? agent.settings : { ...ownOf(agent), ...lead.settings },
      lead.instructions,
    ),
  });
}

export function rosterOf(store: Store, department: DepartmentRecord): string {
  return describeWorkers(store, workersOf(store, department));
}

// "Kai (@kai)": the name people use, and the handle a lead's tools take.
export const calledAs = (agent: AgentRecord) => `${shownName(agent)} (${agent.name})`;

// With the apps each worker reaches, so the lead hands app work to one that has the app (D-68).
export function describeWorkers(store: Store, workers: AgentRecord[]): string {
  if (workers.length === 0) return "You have no workers yet.";
  return workers
    .map((member) => {
      const { harness, model } = member.settings;
      const what = member.purpose ? `: ${member.purpose}` : "";
      const group = member.group ? `, in ${member.group}` : "";
      const apps = reachableApps(store, member);
      const reaches = apps.length === 0 ? "" : `; apps: ${apps.join(", ")}`;
      return `- ${calledAs(member)}, ${member.role ?? "worker"}${group}${what} (${harness}${model ? `, ${model}` : ""}${reaches})`;
    })
    .join("\n");
}
