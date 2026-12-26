import { ListChecks, X } from "lucide-react";
import type { ReactNode } from "react";
import { nameOf } from "../../store/agent-names.ts";
import { useApp } from "../../store/app-store.ts";
import { useKept, writeKept } from "../../store/kept.ts";
import { useMilestones } from "../../store/milestones.ts";
import { Button } from "../../ui/Button.tsx";
import { MilestoneCount } from "../../ui/Marks.tsx";
import { type PaneSize, paneFlag, usePaneWidth } from "../../ui/pane.ts";
import { ResizeHandle } from "../../ui/ResizeHandle.tsx";
import { usePlanOf } from "./agent-plan.ts";
import { useGoalCount } from "./goal-progress.ts";
import { MilestoneList } from "./Milestones.tsx";
import styles from "./Progress.module.css";
import { StepList } from "./ProgressSteps.tsx";
import task from "./TaskView.module.css";

const SIZE: PaneSize = { initial: 360, min: 300, max: 520 };
const HIDDEN = paneFlag("progress-hidden");
const NONE = { done: 0, all: 0 };

const setHidden = (hidden: boolean) => writeKept(HIDDEN, hidden);

type ProgressKind = "milestones" | "steps" | "none";

// Milestones on, or any written, shows them; else a solo agent's steps (D-95).
function useProgressKind(taskId: string, soloAgentId?: string): ProgressKind {
  const record = useApp((state) => state.tasks[taskId]?.task);
  const chiefId = useApp((state) => state.chiefId);
  const milestones = useMilestones(taskId);
  const plan = usePlanOf(taskId, soloAgentId);
  if (record === undefined || (chiefId !== undefined && record.leadAgentId === chiefId)) {
    return "none";
  }
  if (record.milestones === true || milestones.length > 0) return "milestones";
  return plan === undefined ? "none" : "steps";
}

// In the task header; it shows or hides the column.
export function ProgressButton({ taskId, soloAgentId }: { taskId: string; soloAgentId?: string }) {
  const [hidden] = useKept(HIDDEN);
  const kind = useProgressKind(taskId, soloAgentId);
  const count = useGoalCount(taskId) ?? NONE;
  const plan = usePlanOf(taskId, soloAgentId)?.plan ?? [];
  if (kind === "none") return null;
  return (
    <Button onClick={() => setHidden(!hidden)} aria-pressed={!hidden}>
      {kind === "milestones" ? (
        <MilestoneCount {...count} />
      ) : (
        <>
          <ListChecks size={14} aria-hidden />
          Steps {plan.filter((step) => step.status === "completed").length}/{plan.length}
        </>
      )}
    </Button>
  );
}

function Column({
  title,
  done,
  all,
  children,
}: {
  title: string;
  done: number;
  all: number;
  children: ReactNode;
}) {
  const [width, resize] = usePaneWidth("progress", SIZE);
  return (
    <aside className={task.steps} style={{ width }} aria-labelledby="progress-title">
      <div className={`${task.stepsHead} ${styles.head}`}>
        <h2 id="progress-title">{title}</h2>
        <button
          type="button"
          className={task.stepsClose}
          onClick={() => setHidden(true)}
          aria-label={`Hide ${title.toLowerCase()}`}
          title={`Hide ${title.toLowerCase()}`}
        >
          <X size={15} aria-hidden />
        </button>
        <i className={styles.fill} style={{ width: `${(done / (all || 1)) * 100}%` }} />
      </div>
      <div className={styles.body}>{children}</div>
      <ResizeHandle
        label={`Resize ${title.toLowerCase()}`}
        width={width}
        size={SIZE}
        edge="left"
        onResize={resize}
      />
    </aside>
  );
}

// The task's milestones, or a solo agent's own steps, live (D-95).
export function ProgressColumn({ taskId, soloAgentId }: { taskId: string; soloAgentId?: string }) {
  const [hidden] = useKept(HIDDEN);
  const record = useApp((state) => state.tasks[taskId]?.task);
  const agents = useApp((state) => state.agents);
  const kind = useProgressKind(taskId, soloAgentId);
  const milestones = useMilestones(taskId);
  const count = useGoalCount(taskId) ?? NONE;
  const plan = usePlanOf(taskId, soloAgentId);
  if (hidden || kind === "none" || record === undefined) return null;
  const agent = soloAgentId === undefined ? undefined : agents[soloAgentId];
  const steps =
    plan === undefined || agent === undefined ? null : (
      <StepList
        taskId={taskId}
        agent={agent}
        plan={plan.plan}
        stale={plan.stale}
        live={plan.live}
      />
    );
  if (kind === "steps") {
    const done = plan?.plan.filter((step) => step.status === "completed").length ?? 0;
    return (
      <Column title="Steps" done={done} all={plan?.plan.length ?? 0}>
        {plan?.stale ? <p className={styles.note}>Not updated for a while</p> : null}
        {steps}
      </Column>
    );
  }
  return (
    <Column title="Milestones" {...count}>
      <MilestoneList
        taskId={taskId}
        milestones={milestones}
        owner={nameOf(agents[record.leadAgentId ?? soloAgentId ?? ""])}
        editable={record.milestones === true}
        finished={record.state === "ended"}
      />
      {steps === null ? null : (
        <section className={styles.group}>
          <h3>Steps</h3>
          {steps}
        </section>
      )}
    </Column>
  );
}
