import { Check } from "lucide-react";
import type { Agent } from "../../store/agents.ts";
import { useApp, useHarnessName } from "../../store/app-store.ts";
import { useParts } from "../../store/milestones.ts";
import { type AgentState, progressOf, stageOf } from "../../trace/progress.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { chipRole, RoleChip } from "../../ui/RoleChip.tsx";
import { StatusIcon, stateLabel } from "../../ui/StatusIcon.tsx";
import { useModelName } from "../profiles/model-line.ts";
import { ProviderLogo } from "../providers/ProviderLogo.tsx";
import team from "./TeamTaskView.module.css";

export function MemberRow({
  agent,
  state,
  chosen,
  lead = false,
  visiting = false,
  compact = false,
  branches = false,
  onChoose,
}: {
  agent: Agent;
  state: AgentState;
  chosen: boolean;
  lead?: boolean;
  visiting?: boolean;
  // A department lead inside a chief's tree: marked as lead, sized as a worker.
  compact?: boolean;
  // Sub-agents hang below, so a line runs down from the avatar to them.
  branches?: boolean;
  onChoose: () => void;
}) {
  const traces = useApp((state) => state.traces);
  const harness = useHarnessName(agent.latest.options.harness);
  const trace = traces[agent.latest.id];
  const model = useModelName(agent.latest.options, trace?.model ?? agent.latest.options.model);
  const progress = trace === undefined ? undefined : progressOf(trace);
  const step = progress?.step;
  // Once free, a worker shows the part it finished; a lead's own state is the task's, above.
  const part = useParts(agent.taskId).findLast((one) => one.workerAgentId === agent.id);
  const free = state === "idle" || state === "done";
  const finished = free && part?.status === "done" ? (part.title ?? "Finished") : undefined;
  const doing =
    stageOf(state, trace) ??
    (state === "working" && step !== undefined
      ? `Step ${step.number} of ${progress?.stepCount}: ${step.title}`
      : state === "waiting"
        ? "Needs you"
        : stateLabel(state, progress?.subAgents.length ?? 0));
  // Workers sit under their role's heading, so only a lead or a visitor shows it again.
  const chip = (lead && !compact) || visiting ? chipRole(agent.record.role, agent.name) : undefined;
  const classes = [
    team.member,
    lead && !compact ? team.lead : "",
    visiting ? team.visitor : "",
    branches ? team.branches : "",
    state === "stopped" || state === "interrupted" ? team.quiet : "",
  ];
  return (
    <button
      type="button"
      className={classes.join(" ")}
      aria-current={chosen ? "true" : undefined}
      onClick={onChoose}
    >
      <Avatar name={agent.name} colour={agent.colour} size={lead && !compact ? 32 : 26} />
      <span className={team.memberText}>
        <span className={team.nameLine}>
          <strong>{agent.name}</strong>
          {chip === undefined ? null : <RoleChip role={chip} colour={agent.colour} />}
          {lead && !/\blead\b/i.test(chip ?? "") ? (
            <span className={team.leadChip}>Lead</span>
          ) : null}
        </span>
        {lead && free ? null : (
          <span
            className={`${team.doing} ${state === "waiting" ? team.waiting : ""}`}
            title={finished}
          >
            {finished === undefined ? (
              <StatusIcon state={state} size={12} />
            ) : (
              <Check size={13} className={team.finished} aria-label="Finished" />
            )}
            <span className={team.ellipsis}>{finished ?? doing}</span>
          </span>
        )}
        <span className={team.model} title={`${model} on ${harness}`}>
          <ProviderLogo harness={agent.latest.options.harness} size="sm" />
          <span className={team.ellipsis}>{model}</span>
        </span>
      </span>
    </button>
  );
}
