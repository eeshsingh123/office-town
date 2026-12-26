import type { TaskRecord } from "@office-town/contract";
import { stateOf, useWaitingSessions } from "../../store/agents.ts";
import { navigate, useApp } from "../../store/app-store.ts";
import { forSession, writeKept } from "../../store/kept.ts";
import { useLoadProgress } from "../../store/milestones.ts";
import { isBusy } from "../../trace/progress.ts";
import { ModeMarks } from "../../ui/Marks.tsx";
import { useNow } from "../../ui/use-now.ts";
import { TaskStatusIcon } from "../tasks/TaskStatusIcon.tsx";
import { STATUS_LABELS } from "../tasks/task-list.ts";
import { useTaskItems } from "../tasks/use-items.ts";
import { useGoalCount } from "./goal-progress.ts";
import { MemberRow } from "./MemberRow.tsx";
import team from "./TeamTaskView.module.css";

// The same place the part's own page keeps which member it shows.
const openPart = (taskId: string, agentId?: string) => {
  if (agentId !== undefined) writeKept(forSession(`team-task.${taskId}.member`, agentId), agentId);
  navigate({ name: "task", taskId });
};

function PartMarks({ task }: { task: TaskRecord }) {
  useLoadProgress(task.id);
  return (
    <ModeMarks
      milestones={task.milestones === true}
      efficient={task.efficient === true}
      count={useGoalCount(task.id)}
      size={13}
    />
  );
}

// A chief's goal as a tree: each department's part under the chief, and the people on it below.
// A part not started yet has no page to open.
export function GoalParts({ taskId }: { taskId: string }) {
  const now = useNow();
  const goal = useTaskItems(now).find((item) => item.id === taskId);
  const departments = useApp((state) => state.departments);
  const traces = useApp((state) => state.traces);
  const waiting = useWaitingSessions();
  if (goal === undefined || goal.parts.length === 0) return null;
  return (
    <div className={team.tree}>
      {goal.parts.map((part, index) => {
        const lastPart = index === goal.parts.length - 1;
        const leadId = part.task?.leadAgentId;
        const people = part.agents.filter((agent) => !agent.record.guest);
        return (
          <div key={part.id} className={team.partBranch}>
            <div className={`${team.branch} ${team.group}`}>
              <span className={team.groupName}>
                {departments[part.team]?.name ??
                  (part.task === undefined ? "Not started" : "Assistant")}
              </span>
              {part.task === undefined ? null : <PartMarks task={part.task} />}
              <span className={team.groupSummary}>{STATUS_LABELS[part.status]}</span>
            </div>
            <div className={`${team.branch} ${lastPart && people.length === 0 ? team.last : ""}`}>
              <button
                type="button"
                className={team.part}
                disabled={part.task === undefined}
                onClick={() => openPart(part.id)}
              >
                <TaskStatusIcon status={part.status} size={13} />
                <span className={team.partTitle}>{part.title}</span>
              </button>
            </div>
            {people.map((agent, at) => {
              const state = stateOf(agent, traces, waiting.has(agent.latest.id));
              const last = lastPart && at === people.length - 1;
              return (
                <div
                  key={agent.id}
                  className={`${team.branch} ${last ? team.last : ""} ${isBusy(state) ? team.live : ""}`}
                >
                  <MemberRow
                    agent={agent}
                    state={state}
                    chosen={false}
                    lead={agent.id === leadId}
                    compact
                    onChoose={() => openPart(part.id, agent.id)}
                  />
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
