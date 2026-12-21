import { CornerDownRight, X } from "lucide-react";
import { useMemo } from "react";
import { type Agent, agentsInTask, stateOf, useAgent } from "../../store/agents.ts";
import { navigate, useApp } from "../../store/app-store.ts";
import { isOpen, type WaitingRequest } from "../../store/records.ts";
import { type AgentState, progressOf, stageOf } from "../../trace/progress.ts";
import type { Trace, TraceAction } from "../../trace/trace.ts";
import { ContextMenu } from "../../ui/ActionMenu.tsx";
import { Avatar } from "../../ui/Avatar.tsx";
import { Button } from "../../ui/Button.tsx";
import { taskName } from "../../ui/format.ts";
import { STATE_LABELS, StatusIcon, subAgentCount } from "../../ui/StatusIcon.tsx";
import { requestLabel } from "../needs-you/request-label.ts";
import { showSubAgent } from "../task/sub-agent-state.ts";
import { statusOfTask } from "../tasks/task-list.ts";
import styles from "./AgentCard.module.css";
import { agentMenu } from "./agent-menu.tsx";
import { selectAgent } from "./office-state.ts";

// Those that need the user come first.
export const STATE_ORDER: AgentState[] = [
  "waiting",
  "working",
  "starting",
  "background",
  "failed",
  "done",
  "idle",
  "interrupted",
  "stopped",
];

// On a task that has not ended, so it cannot join another (the core's rule too).
export function isBusy(agent: Agent): boolean {
  return isOpen(agent.latest) && (agent.task.state === "working" || agent.task.state === "waiting");
}

// Its task waits for review as Tasks and the Board show it; only the agent that owns it offers it.
export function toReview(agent: Agent, state: AgentState): boolean {
  if (state !== "done" && state !== "idle") return false;
  const known = useApp.getState();
  return (
    statusOfTask(known, agent.taskId) === "review" &&
    agentsInTask(known, agent.taskId)[0]?.id === agent.id
  );
}

interface AgentStatus {
  agent: Agent;
  state: AgentState;
  // What it asks, does now, or last did.
  line: string;
  // Its own sub-agents still at work, oldest first.
  subAgents: TraceAction[];
}

function lineOf(
  agent: Agent,
  state: AgentState,
  request: WaitingRequest | undefined,
  trace: Trace | undefined,
): string {
  const title = taskName(agent.task);
  if (request !== undefined) return requestLabel(request);
  if (state === "working" || state === "starting") {
    const stage = stageOf(state, trace);
    if (stage !== undefined) return stage;
    const progress = trace === undefined ? undefined : progressOf(trace);
    if (progress?.step !== undefined) {
      return `Step ${progress.step.number} of ${progress.stepCount}: ${progress.step.title}`;
    }
    return progress?.current?.title ?? title;
  }
  // Its chip says it waits on sub-agents.
  return state === "idle" || state === "background" ? title : `${STATE_LABELS[state]}: ${title}`;
}

function useAgentStatus(agentId: string): AgentStatus | undefined {
  const agent = useAgent(agentId);
  const trace = useApp((state) =>
    agent === undefined ? undefined : state.traces[agent.latest.id],
  );
  const waiting = useApp((state) => state.waiting);
  return useMemo(() => {
    if (agent === undefined) return undefined;
    const request = Object.values(waiting).find((one) => one.event.sessionId === agent.latest.id);
    const state = stateOf(
      agent,
      trace === undefined ? {} : { [agent.latest.id]: trace },
      request !== undefined,
    );
    const subAgents = trace === undefined ? [] : progressOf(trace).subAgents;
    return { agent, state, line: lineOf(agent, state, request, trace), subAgents };
  }, [agent, trace, waiting]);
}

// Its one main action, as on the Board: answer what it asks, or review what it finished.
function MainAction({ status }: { status: AgentStatus }) {
  const { agent, state } = status;
  if (state === "waiting") {
    return (
      <Button className={styles.answer} onClick={() => selectAgent(agent.id)}>
        Answer
      </Button>
    );
  }
  const [first] = status.subAgents;
  if (state === "background" && first !== undefined) {
    return (
      <button
        type="button"
        className={styles.subAgents}
        onClick={() => {
          showSubAgent(agent.taskId, agent.latest.id, first.id);
          navigate({ name: "task", taskId: agent.taskId });
        }}
      >
        <CornerDownRight size={12} aria-hidden />
        {subAgentCount(status.subAgents.length)}
      </button>
    );
  }
  if (toReview(agent, state)) {
    return <Button onClick={() => navigate({ name: "task", taskId: agent.taskId })}>Review</Button>;
  }
  return <StatusIcon state={state} />;
}

interface AgentCardProps {
  agentId: string;
  // Shown beside the name, apart from the step, such as the room it sits in.
  where?: string | undefined;
  onUnpin?: () => void;
}

export function AgentCard({ agentId, where, onUnpin }: AgentCardProps) {
  const status = useAgentStatus(agentId);
  if (status === undefined) return null;
  const { agent, state, line } = status;
  return (
    <ContextMenu menu={() => agentMenu(agent.id)}>
      <div className={`${styles.card} ${state === "waiting" ? styles.needsYou : ""}`}>
        <button
          type="button"
          className={styles.open}
          onClick={() => selectAgent(agent.id)}
          aria-label={`${agent.name}: ${line}`}
        >
          <Avatar name={agent.name} colour={agent.colour} size={24} />
          <span className={styles.text}>
            <span className={styles.nameLine}>
              <strong>{agent.name}</strong>
              {where === undefined ? null : <span className={styles.where}>{where}</span>}
            </span>
            <span>{line}</span>
          </span>
        </button>
        <MainAction status={status} />
        {onUnpin === undefined ? null : (
          <button
            type="button"
            className={styles.unpin}
            onClick={onUnpin}
            aria-label={`Unpin ${agent.name}`}
            title="Unpin"
          >
            <X size={13} aria-hidden />
          </button>
        )}
      </div>
    </ContextMenu>
  );
}
