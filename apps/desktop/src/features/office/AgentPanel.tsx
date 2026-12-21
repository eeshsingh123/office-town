import { ArrowUpRight, Check, Pin, PinOff, X } from "lucide-react";
import { useState } from "react";
import { navigate, useApp } from "../../store/app-store.ts";
import { isOpen } from "../../store/records.ts";
import { isBusy, progressOf } from "../../trace/progress.ts";
import type { TraceAction } from "../../trace/trace.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { Button } from "../../ui/Button.tsx";
import { ConfirmButton } from "../../ui/ConfirmDialog.tsx";
import { clockTime, taskName } from "../../ui/format.ts";
import { AgentConnectors } from "../connectors/AgentConnectors.tsx";
import { AppLogo } from "../connectors/AppLogo.tsx";
import { ResultCard } from "../outputs/OutputCards.tsx";
import { useResults } from "../outputs/use-task-outputs.ts";
import { effortLabel } from "../profiles/model-name.ts";
import { ProviderLogo } from "../providers/ProviderLogo.tsx";
import { RequestCard } from "../requests/RequestCard.tsx";
import { ReviewDialog } from "../task/ReviewDialog.tsx";
import { tokenCount, useRunFacts } from "../task/run-facts.ts";
import { stopAgentAsk } from "../task/stop-asks.ts";
import { AgentName } from "./AgentName.tsx";
import type { FloorAgent } from "./Floor.tsx";
import styles from "./Office.module.css";
import { pin, unpin, usePinned } from "./pins.ts";
import {
  PanelHeader,
  PanelSection,
  PersonPlace,
  Properties,
  SectionAction,
  StateChip,
} from "./SidePanel.tsx";

// A CLI's own lookups before it acts, shown nowhere as work.
const HELPER_STEP = /^(ToolSearch|tool_search)\b/i;

function DoneLine({ action }: { action: TraceAction }) {
  return (
    <li className={styles.action}>
      {action.status === "failed" ? (
        <X size={14} className={styles.bad} aria-label="Failed" />
      ) : action.app !== undefined ? (
        <AppLogo app={action.app} size="sm" />
      ) : (
        <Check size={14} className={styles.ok} aria-label="Done" />
      )}
      <span className={styles.actionTitle}>{action.title}</span>
      <time className={styles.actionTime}>{clockTime(action.endedAt ?? action.startedAt)}</time>
    </li>
  );
}

export function AgentHeader({ member }: { member: FloorAgent }) {
  const { agent, state } = member;
  const department = useApp((app) =>
    agent.record.departmentId === undefined
      ? undefined
      : app.departments[agent.record.departmentId],
  );
  const role = agent.record.guest
    ? "Reviewer"
    : department?.leadAgentId === agent.id
      ? "Lead"
      : agent.record.role;
  return (
    <PanelHeader
      picture={<Avatar name={agent.name} colour={agent.colour} size={36} />}
      title={<AgentName agentId={agent.id} name={agent.name} />}
      subtitle={
        <PersonPlace
          name={agent.name}
          colour={agent.colour}
          role={role}
          place={agent.record.guest ? undefined : department?.name}
        />
      }
      status={<StateChip state={state} />}
    />
  );
}

export function AgentNow({ member }: { member: FloorAgent }) {
  const { agent, state } = member;
  const { latest } = agent;
  const trace = useApp((app) => app.traces[latest.id]);
  const waiting = useApp((app) =>
    Object.values(app.waiting).find(({ event }) => event.sessionId === latest.id),
  );
  // Loads every session of its task, for its tokens; the latest also gives its step.
  const facts = useRunFacts(agent);
  const results = useResults(agent.taskId).filter((output) => output.agentId === agent.id);
  const progress = trace === undefined ? undefined : progressOf(trace);
  // Helper steps, such as a tool search, are no work to show.
  const done =
    progress?.recent.filter(
      (action) => action.status !== "running" && !HELPER_STEP.test(action.title),
    ) ?? [];
  const busy = isBusy(state);

  return (
    <>
      {waiting === undefined ? null : <RequestCard event={waiting.event} />}

      <PanelSection title={busy ? "Working on" : "Last task"}>
        <button
          type="button"
          className={styles.taskLink}
          onClick={() => navigate({ name: "task", taskId: agent.taskId })}
        >
          {taskName(agent.task)}
          <ArrowUpRight size={14} aria-hidden />
        </button>
        {busy ? (
          <div className={styles.live}>
            <span className={styles.pulse} aria-hidden />
            <span className={styles.liveText}>{progress?.current?.title ?? "Thinking"}</span>
          </div>
        ) : null}
        {progress?.step === undefined || !busy ? null : (
          <div>
            <div className={styles.step}>
              Step {progress.step.number} of {progress.stepCount}: {progress.step.title}
            </div>
            <div className={styles.bar}>
              <i style={{ width: `${(progress.stepsDone / progress.stepCount) * 100}%` }} />
            </div>
          </div>
        )}
      </PanelSection>

      {results[0] === undefined ? null : (
        <PanelSection
          title="Latest result"
          action={
            results.length > 1 ? (
              <SectionAction
                label={`All ${results.length}`}
                onClick={() => navigate({ name: "task", taskId: agent.taskId, tab: "outputs" })}
              />
            ) : undefined
          }
        >
          <ResultCard output={results[0]} />
        </PanelSection>
      )}

      {done.length === 0 ? null : (
        <PanelSection title="Last done">
          <ul className={styles.actions}>
            {done.map((action) => (
              <DoneLine key={action.id} action={action} />
            ))}
          </ul>
        </PanelSection>
      )}

      <AgentConnectors agent={agent.record} />

      <PanelSection title="Runs on">
        <Properties
          rows={[
            [
              "App",
              <>
                <ProviderLogo harness={agent.latest.options.harness} size="sm" />
                {facts.harness}
              </>,
            ],
            ["Model", facts.model],
            [
              "Effort",
              agent.latest.options.effort === undefined
                ? undefined
                : effortLabel(agent.latest.options.effort),
            ],
            ["Permissions", facts.permissions.label],
            ["Time", facts.duration],
            ["Tokens", tokenCount(facts.tokens)],
          ]}
        />
      </PanelSection>
    </>
  );
}

export function AgentFooter({ member }: { member: FloorAgent }) {
  const { agent } = member;
  const [asking, setAsking] = useState(false);
  const pinned = usePinned().includes(agent.id);
  return (
    <>
      <Button variant="primary" onClick={() => navigate({ name: "task", taskId: agent.taskId })}>
        Open task
      </Button>
      {agent.record.guest ? null : (
        <Button variant="ghost" onClick={() => setAsking(true)}>
          Send for review
        </Button>
      )}
      <Button variant="ghost" onClick={() => (pinned ? unpin([agent.id]) : pin([agent.id]))}>
        {pinned ? <PinOff size={14} aria-hidden /> : <Pin size={14} aria-hidden />}
        {pinned ? "Unpin" : "Pin"}
      </Button>
      {isOpen(agent.latest) ? (
        <ConfirmButton variant="ghost" ask={stopAgentAsk(agent.name, agent.latest.id)}>
          Stop
        </ConfirmButton>
      ) : null}
      <ReviewDialog agent={agent} open={asking} onOpenChange={setAsking} />
    </>
  );
}
