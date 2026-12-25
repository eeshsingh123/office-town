import { type AgentRecord, shownName } from "@office-town/contract";

// The name people read for an agent: a full name, unique for every new person, so it is never
// told apart by role or place (D-170). Its handle (`record.name`) is for leads and tools.
export function nameOf(record: AgentRecord): string;
export function nameOf(record: AgentRecord | undefined): string | undefined;
export function nameOf(record: AgentRecord | undefined): string | undefined {
  return record === undefined ? undefined : shownName(record);
}

// On a team of its own: no department, and neither the chief nor a reviewer called in once.
const isAssistant = (record: AgentRecord): boolean =>
  record.departmentId === undefined && record.guest !== true && record.role !== "Chief";

// The name where it says who works on something: a one-off task's agent is marked, as no
// department beside it tells what it is.
export const nameAndKind = (record: AgentRecord): string =>
  isAssistant(record) ? `${nameOf(record)} (Assistant)` : nameOf(record);
