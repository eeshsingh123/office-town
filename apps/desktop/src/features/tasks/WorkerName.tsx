import { nameAndKind } from "../../store/agent-names.ts";
import type { Agent } from "../../store/agents.ts";
import { useApp } from "../../store/app-store.ts";
import { useModelName } from "../profiles/model-line.ts";

// Who works on a task: its department, the chief's chosen name, or "Otto Pebble (Assistant) on
// Haiku 5.5". A narrow place leaves the model out, and a list already headed Assistants the kind.
export function WorkerName({
  agent,
  others = 0,
  showModel = true,
  showKind = true,
}: {
  agent: Agent;
  others?: number;
  showModel?: boolean;
  showKind?: boolean;
}) {
  const departmentId = agent.record.departmentId;
  const department = useApp((state) =>
    departmentId === undefined ? undefined : state.departments[departmentId]?.name,
  );
  const chief = useApp((state) => state.chiefId === agent.id);
  const model = useModelName(agent.latest.options, agent.latest.options.model);
  const assistant = showKind ? nameAndKind(agent.record) : agent.name;
  const name = chief
    ? agent.name
    : (department ?? (showModel ? `${assistant} on ${model}` : assistant));
  return <>{others === 0 ? name : `${name} and ${others} more`}</>;
}
