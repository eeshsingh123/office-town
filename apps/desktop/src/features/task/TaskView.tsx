import { useEffect, useMemo, useState } from "react";
import { agentsInTask, stateOf, useWaitingSessions } from "../../store/agents.ts";
import { useApp } from "../../store/app-store.ts";
import { track } from "../../store/live.ts";
import { useLoadProgress } from "../../store/milestones.ts";
import { isBusy, type Progress, progressOf, stageOf } from "../../trace/progress.ts";
import { requestKey } from "../../trace/trace.ts";
import { OpensFiles } from "../../ui/Markdown.tsx";
import { useFileOpener } from "../outputs/file-links.ts";
import { OutputsPane } from "../outputs/OutputsPane.tsx";
import { TaskTabs, useTaskTab } from "../outputs/TaskTabs.tsx";
import { DeliveryLine } from "../updates/Delivery.tsx";
import { useFollow, useStreamedLength } from "./follow.ts";
import { JumpToLatest } from "./JumpToLatest.tsx";
import { MessageBox } from "./MessageBox.tsx";
import { PermissionChip } from "./PermissionChip.tsx";
import { ProgressButton } from "./ProgressColumn.tsx";
import { ReviewBar, useReviewBarShown } from "./ReviewBar.tsx";
import { ReviewDialog } from "./ReviewDialog.tsx";
import { ReviewOffer } from "./ReviewOffer.tsx";
import { ModelLine, RunDetailsButton } from "./RunCard.tsx";
import { AgentTrace } from "./SessionTrace.tsx";
import { StopButton } from "./StopButton.tsx";
import { SideColumn } from "./SubAgentPanel.tsx";
import { stopAgentAsk } from "./stop-asks.ts";
import { TaskHeader } from "./TaskHeader.tsx";
import { ReviewAction } from "./TaskTools.tsx";
import styles from "./TaskView.module.css";
import { TeamTaskView } from "./TeamTaskView.tsx";

// The step, or else what it is doing right now.
function doingNow(progress: Progress | undefined): string | undefined {
  if (progress?.step === undefined) return progress?.current?.title;
  return `Step ${progress.step.number} of ${progress.stepCount}: ${progress.step.title}`;
}

// A solo agent's task shows as a team once a guest joins it.
export function TaskView({ taskId }: { taskId: string }) {
  const several = useApp((state) => {
    const entry = state.tasks[taskId];
    if (entry?.task.leadAgentId !== undefined) return true;
    const agentIds = new Set(entry?.sessionIds.map((id) => state.sessions[id]?.agentId));
    return agentIds.size > 1;
  });
  return several ? <TeamTaskView taskId={taskId} /> : <SoloTaskView taskId={taskId} />;
}

function SoloTaskView({ taskId }: { taskId: string }) {
  const agents = useApp((state) => state.agents);
  const tasks = useApp((state) => state.tasks);
  const sessions = useApp((state) => state.sessions);
  const agent = useMemo(
    () => agentsInTask({ agents, tasks, sessions }, taskId)[0],
    [agents, tasks, sessions, taskId],
  );
  const waitingSessions = useWaitingSessions();
  const traces = useApp((state) => state.traces);
  const waiting = useApp((state) =>
    Object.values(state.waiting).find(({ event }) => event.sessionId === agent?.latest.id),
  );
  const trace = agent === undefined ? undefined : traces[agent.latest.id];
  const streamed = useStreamedLength(trace?.sessionId);
  const chat = `${taskId}:${agent?.id}`;
  const follow = useFollow(chat, `${trace?.position}:${streamed}`);
  const [asking, setAsking] = useState(false);
  const [details, setDetails] = useState(false);
  const tab = useTaskTab(taskId);
  const reviewBar = useReviewBarShown(taskId);
  useLoadProgress(taskId);
  const settled =
    agent === undefined || !isBusy(stateOf(agent, traces, waitingSessions.has(agent.latest.id)));
  const openFile = useFileOpener(taskId, settled);

  useEffect(() => {
    if (agent === undefined) void track(taskId);
  }, [agent, taskId]);
  if (agent === undefined) return <p className={styles.loading}>Loading the task</p>;

  const { latest } = agent;
  const state = stateOf(agent, traces, waitingSessions.has(latest.id));
  const progress = trace === undefined ? undefined : progressOf(trace);
  const busy = isBusy(state);
  const review = () => setAsking(true);
  // Solo has no people column, so what the agent is doing sits beside the task's status.
  const doing = busy ? (stageOf(state, trace) ?? doingNow(progress)) : undefined;
  return (
    <section className={styles.view} aria-labelledby="task-title">
      <TaskHeader
        task={agent.task}
        crumbs={[{ label: "Tasks", view: { name: "tasks" } }]}
        after={
          waiting !== undefined ? (
            <button
              type="button"
              className={styles.jump}
              onClick={() =>
                document
                  .getElementById(requestKey(waiting.event.payload.requestId))
                  ?.scrollIntoView({ block: "center" })
              }
            >
              Jump to it
            </button>
          ) : doing === undefined ? null : (
            <span className={styles.doing}>{doing}</span>
          )
        }
      >
        <TaskTabs taskId={taskId} />
        {tab.outputs ? null : <ProgressButton taskId={taskId} soloAgentId={agent.id} />}
        <RunDetailsButton agent={agent} open={details} onOpenChange={setDetails} />
        {busy || state === "waiting" ? (
          <StopButton ask={stopAgentAsk(agent.name, latest.id)} />
        ) : null}
      </TaskHeader>

      {tab.outputs ? (
        <>
          <OutputsPane taskId={taskId} chosen={tab.output} onChoose={tab.choose} />
          <div className={styles.outputsReview}>
            <ReviewBar agent={agent} onReview={review} showsResult={false} />
          </div>
        </>
      ) : (
        <div className={styles.body}>
          <div className={styles.column}>
            <div className={styles.scroll} ref={follow.ref} onScroll={follow.onScroll}>
              <div className={styles.traceWidth}>
                <OpensFiles.Provider value={openFile}>
                  <AgentTrace
                    key={agent.id}
                    chat={chat}
                    sessions={agent.sessions}
                    settled={settled}
                    onDrawn={follow.drawn}
                  />
                </OpensFiles.Provider>
                <DeliveryLine delivery={agent.task.delivery} inChat />
                <ReviewOffer agent={agent} members={[agent]} onReview={review} />
              </div>
              <JumpToLatest follow={follow} />
            </div>
            <div className={styles.foot}>
              <MessageBox
                agent={agent}
                above={<ReviewBar agent={agent} onReview={review} />}
                actions={
                  <>
                    {reviewBar ? null : <ReviewAction onClick={review} />}
                    <span className={styles.composerEnd}>
                      <ModelLine agent={agent} onOpen={() => setDetails(true)} />
                      <PermissionChip agent={agent} />
                    </span>
                  </>
                }
              />
            </div>
          </div>
          <SideColumn taskId={taskId} soloAgentId={agent.id} />
        </div>
      )}
      <ReviewDialog agent={agent} open={asking} onOpenChange={setAsking} />
    </section>
  );
}
