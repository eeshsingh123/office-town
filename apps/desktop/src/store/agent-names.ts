import { type AgentRecord, type DepartmentRecord, shownName } from "@office-town/contract";
import { useApp } from "./app-store.ts";

type Records = Record<string, AgentRecord>;

const labels = new WeakMap<Records, Map<string, string>>();

// Standing agents (department members and the chief) that show the same name are told apart by
// role, else by department: "Kai, Researcher". Never by a number (D-161).
function labelsOf(agents: Records, departments: Record<string, DepartmentRecord>) {
  const known = labels.get(agents);
  if (known !== undefined) return known;
  const { chiefId } = useApp.getState();
  const byName = new Map<string, AgentRecord[]>();
  for (const agent of Object.values(agents)) {
    if (agent.departmentId === undefined && agent.id !== chiefId) continue;
    const key = shownName(agent).toLowerCase();
    byName.set(key, [...(byName.get(key) ?? []), agent]);
  }
  const found = new Map<string, string>();
  for (const same of byName.values()) {
    if (same.length < 2) continue;
    const roles = new Set(same.map((agent) => agent.role?.trim().toLowerCase()));
    for (const agent of same) {
      const role = agent.role?.trim();
      const place =
        roles.size === same.length && role
          ? role
          : agent.departmentId === undefined
            ? undefined
            : departments[agent.departmentId]?.name;
      if (place !== undefined) found.set(agent.id, `${shownName(agent)}, ${place}`);
    }
  }
  labels.set(agents, found);
  return found;
}

// The name people read for an agent. Its handle (`record.name`) is for leads and tools.
export function nameOf(record: AgentRecord): string;
export function nameOf(record: AgentRecord | undefined): string | undefined;
export function nameOf(record: AgentRecord | undefined): string | undefined {
  if (record === undefined) return undefined;
  const { agents, departments } = useApp.getState();
  return labelsOf(agents, departments).get(record.id) ?? shownName(record);
}
