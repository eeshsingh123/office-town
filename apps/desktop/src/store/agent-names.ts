import { type AgentRecord, shownName } from "@office-town/contract";

// The name people read for an agent: a full name, unique for every new person, so it is never
// told apart by role or place (D-170). Its handle (`record.name`) is for leads and tools.
export function nameOf(record: AgentRecord): string;
export function nameOf(record: AgentRecord | undefined): string | undefined;
export function nameOf(record: AgentRecord | undefined): string | undefined {
  return record === undefined ? undefined : shownName(record);
}
