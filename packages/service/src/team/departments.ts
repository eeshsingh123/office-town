import type {
  Audience,
  DepartmentRecord,
  DepartmentSettings,
  NewDepartmentRequest,
  Team,
} from "@office-town/contract";
import { createAgent } from "../agents/agents.ts";
import { SessionNotRunningError } from "../registry/session-registry.ts";
import { RecordNotFoundError, type Store } from "../store/store.ts";
import { requireWorkspaceFolders } from "../task-folders.ts";
import {
  applyLead,
  applyTeam,
  checkTeam,
  DepartmentBusyError,
  rosterOf,
  type TeamContext,
  TeamError,
} from "./members.ts";
import { deleteTask, isClaimed } from "./team-tasks.ts";

function departmentOf({ store }: TeamContext, id: string): DepartmentRecord {
  const department = store.getDepartment(id);
  if (department === undefined) throw new RecordNotFoundError("department");
  return department;
}

// A lead not at work learns the team from its next brief, so it is not woken just to be told.
async function tellLead(
  { store, registry }: TeamContext,
  department: DepartmentRecord,
  text: string,
  summary: string,
): Promise<void> {
  const taskId = store.activeTaskOf(department.id);
  if (taskId === undefined) return;
  const session = store
    .listSessions(taskId)
    .findLast(
      (candidate) =>
        candidate.agentId === department.leadAgentId &&
        (candidate.status === "starting" || candidate.status === "running"),
    );
  if (session === undefined) return;
  try {
    await registry.tell(session.id, { text, origin: { kind: "notice", summary } });
  } catch (error) {
    // A lead stopped meanwhile can still read its team with team_status.
    if (!(error instanceof SessionNotRunningError)) throw error;
  }
}

// Each named once, and each with folders to work in.
function checkWorkspaces(store: Store, workspaceIds: string[]): void {
  if (new Set(workspaceIds).size !== workspaceIds.length) {
    throw new TeamError("A workspace is named twice.");
  }
  for (const id of workspaceIds) requireWorkspaceFolders(store.useWorkspace(id));
}

export function createDepartment(
  context: TeamContext,
  { team, workspaceIds, autonomy, lead: newLead, purpose, rules }: NewDepartmentRequest,
): DepartmentRecord {
  const { store } = context;
  checkWorkspaces(store, workspaceIds);
  checkTeam(store, undefined, team);
  const lead = createAgent(store, newLead, {
    role: "Lead",
    ...(team.lead?.name === undefined ? {} : { name: team.lead.name }),
    autonomy,
  });
  const department = store.createDepartment({
    name: team.name,
    workspaceIds,
    autonomy,
    leadAgentId: lead.id,
    branchPerWorker: true,
    codeFlow: false,
    ...(purpose === undefined ? {} : { purpose }),
    ...(rules === undefined ? {} : { rules }),
  });
  store.updateAgent(lead.id, { ...lead, departmentId: department.id });
  if (team.lead !== undefined) applyLead(store, department, team.lead);
  applyTeam(store, department, team);
  return department;
}

export async function changeTeam(
  context: TeamContext,
  departmentId: string,
  team: Team,
): Promise<DepartmentRecord> {
  const { store } = context;
  const current = departmentOf(context, departmentId);
  checkTeam(store, current, team);
  const department = store.updateDepartment(departmentId, { ...current, name: team.name });
  if (team.lead !== undefined) applyLead(store, department, team.lead);
  const { added, removed, updated } = applyTeam(store, department, team);
  const changes = [
    ...added.map((agent) => `${agent.name} joined as ${agent.role}`),
    ...removed.map((agent) => `${agent.name} left`),
    ...updated.map((agent) => `${agent.name} is now ${agent.role}`),
  ];
  // A save that left the team as it was does not cost the lead a turn.
  if (changes.length === 0) return department;
  await tellLead(
    context,
    department,
    `The user changed your team: ${changes.join("; ")}. Your workers now:\n${rosterOf(store, department)}`,
    `You changed the team: ${changes.join("; ")}`,
  );
  return department;
}

// Refused while it works or a plan still counts on it. Its agents and tasks go only when asked.
export async function removeDepartment(
  context: TeamContext,
  departmentId: string,
  withHistory: boolean,
): Promise<void> {
  const { store } = context;
  const department = departmentOf(context, departmentId);
  const planned = store.listOpenPieces().some((piece) => piece.departmentId === departmentId);
  if (store.activeTaskOf(departmentId) !== undefined || isClaimed(departmentId) || planned) {
    throw new DepartmentBusyError(department.name);
  }
  const members = store.listMembers(departmentId);
  store.removeDepartment(departmentId);
  if (withHistory) {
    for (const taskId of store.tasksOfDepartment(departmentId)) await deleteTask(context, taskId);
    store.deleteDepartmentIfUnused(departmentId);
    for (const member of members) store.deleteAgentIfUnused(member.id);
  }
  const deleted = members.filter((member) => store.getAgent(member.id) === undefined);
  await forgetSharing(
    store,
    departmentId,
    deleted.map((member) => member.id),
  );
}

// Files and apps shared with a removed department, or with agents deleted with it, stop naming
// them. Each stays where it is: one shared with nobody else is kept, shared with no one (D-159).
async function forgetSharing(store: Store, departmentId: string, agentIds: string[]) {
  const names = (audience: Audience) =>
    audience.departmentIds.includes(departmentId) ||
    audience.agentIds.some((id) => agentIds.includes(id));
  const without = (audience: Audience): Audience => ({
    ...audience,
    departmentIds: audience.departmentIds.filter((id) => id !== departmentId),
    agentIds: audience.agentIds.filter((id) => !agentIds.includes(id)),
  });
  for (const item of store.listLibrary()) {
    if (names(item.givenTo))
      await store.changeLibraryItem(item.id, { givenTo: without(item.givenTo) });
  }
  for (const connector of store.listConnectors()) {
    if (names(connector.audience)) {
      store.updateConnector(connector.id, { audience: without(connector.audience) });
    }
  }
}

export function updateDepartment(
  context: TeamContext,
  departmentId: string,
  settings: DepartmentSettings,
): DepartmentRecord {
  const current = departmentOf(context, departmentId);
  // A running goal keeps the workspace it started in; the change applies from the next one.
  if (settings.workspaceIds.join() !== current.workspaceIds.join()) {
    checkWorkspaces(context.store, settings.workspaceIds);
  }
  return context.store.updateDepartment(departmentId, settings);
}
