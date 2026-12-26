import {
  awaitsUser,
  type DelegationRecord,
  type MilestoneCheck,
  type MilestoneRecord,
} from "@office-town/contract";
import {
  Check,
  ChevronRight,
  Circle,
  CircleMinus,
  Hand,
  LoaderCircle,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import { api } from "../../api/client.ts";
import { nameOf } from "../../store/agent-names.ts";
import { useApp } from "../../store/app-store.ts";
import { useParts } from "../../store/milestones.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { Button } from "../../ui/Button.tsx";
import { MilestoneMark, type MilestoneState } from "../../ui/Marks.tsx";
import { showToast } from "../../ui/Toast.tsx";
import { usePlanOf } from "./agent-plan.ts";
import { AddMilestone, MilestoneEditor } from "./MilestoneEditor.tsx";
import styles from "./Milestones.module.css";
import { StepList } from "./ProgressSteps.tsx";

// Past this many, the reached ones fold into one row so what is left stays in view.
const FOLD_PAST = 3;
const TITLE_LENGTH = 60;

function CheckRow({ check }: { check: MilestoneCheck }) {
  const failed = check.outcome === "fail";
  const [open, setOpen] = useState(failed);
  const body = (
    <>
      {check.outcome === "pass" ? (
        <Check size={14} className={styles.ok} aria-label="Passed" />
      ) : failed ? (
        <X size={14} className={styles.bad} aria-label="Failed" />
      ) : (
        <Circle size={9} className={styles.quiet} aria-hidden />
      )}
      <span>{check.text}</span>
    </>
  );
  if (check.note === undefined) return <li className={styles.check}>{body}</li>;
  return (
    <li>
      <button
        type="button"
        className={styles.check}
        aria-expanded={open}
        title={open ? "Hide what the checker saw" : "Show what the checker saw"}
        onClick={() => setOpen(!open)}
      >
        {body}
      </button>
      {open ? <p className={styles.saw}>{check.note}</p> : null}
    </li>
  );
}

export function CheckList({ checks }: { checks: readonly MilestoneCheck[] }) {
  if (checks.length === 0) return null;
  return (
    <ul className={styles.checks}>
      {checks.map((check) => (
        // A new result opens or closes its row afresh.
        <CheckRow key={`${check.text} ${check.outcome}`} check={check} />
      ))}
    </ul>
  );
}

function partTitle(part: DelegationRecord): string {
  if (part.title !== undefined) return part.title;
  const first = part.brief.split("\n")[0]?.trim() ?? "";
  return first.length > TITLE_LENGTH ? `${first.slice(0, TITLE_LENGTH)}…` : first;
}

function PartIcon({ status }: { status: DelegationRecord["status"] }) {
  if (status === "working") {
    return <LoaderCircle size={13} className={`${styles.running} spin`} aria-label="Working" />;
  }
  if (status === "done") return <Check size={14} className={styles.ok} aria-label="Done" />;
  if (status === "failed") return <X size={14} className={styles.bad} aria-label="Failed" />;
  return <CircleMinus size={13} className={styles.quiet} aria-label="Stopped" />;
}

// What one worker was given; it opens to that worker's own steps.
function Part({ part }: { part: DelegationRecord }) {
  const worker = useApp((state) => state.agents[part.workerAgentId]);
  const plan = usePlanOf(part.taskId, part.workerAgentId);
  const [open, setOpen] = useState(false);
  const title = partTitle(part);
  const row = (
    <>
      {worker === undefined ? (
        <span />
      ) : (
        <Avatar name={nameOf(worker)} colour={worker.colour} size={20} />
      )}
      <span className={styles.partText}>
        <span className={styles.partName}>{nameOf(worker) ?? "A worker"}</span>
        <span className={styles.partTitle}>{title}</span>
      </span>
      <PartIcon status={part.status} />
    </>
  );
  if (plan === undefined || worker === undefined) {
    return (
      <li className={styles.part} title={title}>
        {row}
      </li>
    );
  }
  return (
    <li>
      <button
        type="button"
        className={styles.part}
        aria-expanded={open}
        title={title}
        onClick={() => setOpen(!open)}
      >
        {row}
      </button>
      {open ? (
        <div className={styles.partSteps}>
          <StepList
            taskId={part.taskId}
            agent={worker}
            plan={plan.plan}
            stale={plan.stale}
            live={plan.live && part.status === "working"}
          />
        </div>
      ) : null}
    </li>
  );
}

function Parts({ parts }: { parts: readonly DelegationRecord[] }) {
  if (parts.length === 0) return null;
  return (
    <ul className={styles.parts}>
      {parts.map((part) => (
        <Part key={part.id} part={part} />
      ))}
    </ul>
  );
}

// Who has it now, or who found it reached.
function Standing({ milestone }: { milestone: MilestoneRecord }) {
  const { checking, status, reportedBy, proof, rounds, delivery, origin } = milestone;
  const checker = useApp((state) => state.agents[reportedBy ?? ""]);
  const told = useApp((state) => state.agents[delivery?.agentId ?? ""]);
  if (checking) {
    return (
      <p className={styles.standing}>
        <LoaderCircle size={13} className={`${styles.running} spin`} aria-hidden />
        Another agent is trying it
      </p>
    );
  }
  if (status === "met") {
    const by = checker === undefined ? proof : `Checked by ${nameOf(checker)}`;
    if (by === undefined) return null;
    return (
      <p className={styles.standing}>
        {checker === undefined ? null : (
          <Avatar name={nameOf(checker)} colour={checker.colour} size={16} />
        )}
        {by}
      </p>
    );
  }
  if (awaitsUser(milestone)) return <p className={styles.standing}>Waiting for your answer</p>;
  if (delivery !== undefined) {
    const name = nameOf(told) ?? "the agent";
    return (
      <p className={styles.standing}>
        {delivery.state === "telling"
          ? `Sending to ${name}`
          : `${name} got your ${origin === "user" ? "milestone" : "change"}`}
      </p>
    );
  }
  if (rounds === 0) return null;
  return <p className={styles.standing}>Sent back {rounds === 1 ? "once" : `${rounds} times`}</p>;
}

function Milestone({
  milestone,
  parts,
  state,
  editable,
  owner,
}: {
  milestone: MilestoneRecord;
  parts: readonly DelegationRecord[];
  state: MilestoneState;
  editable: boolean;
  owner: string | undefined;
}) {
  const now = state === "now";
  const [opened, setOpened] = useState(false);
  const [mode, setMode] = useState<"view" | "edit" | "remove">("view");
  if (mode === "edit") {
    return (
      <li>
        <MilestoneEditor
          milestone={milestone}
          onSave={(edit) => api.editMilestone(milestone.id, edit)}
          onClose={() => setMode("view")}
        />
      </li>
    );
  }
  const open = now || opened;
  const remove = () => {
    api.removeMilestone(milestone.id).catch(() => {
      showToast("The milestone could not be removed.");
    });
  };
  return (
    <li
      className={`${styles.milestone} ${now ? styles.now : ""} ${state === "met" ? styles.met : ""}`}
    >
      <div className={styles.head}>
        <button
          type="button"
          className={styles.title}
          aria-expanded={open}
          disabled={now}
          onClick={() => setOpened(!opened)}
        >
          <MilestoneMark state={state} size={now ? 18 : 16} />
          <span>{milestone.outcome}</span>
        </button>
        {milestone.waitForUser && state !== "met" ? (
          <span className={styles.hand} title="Asks you before going on">
            <Hand size={14} aria-label="Asks you before going on" />
          </span>
        ) : null}
        {editable ? (
          <span className={styles.tools}>
            <button type="button" aria-label="Edit" title="Edit" onClick={() => setMode("edit")}>
              <Pencil size={14} aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Remove"
              title="Remove"
              onClick={() => setMode("remove")}
            >
              <Trash2 size={14} aria-hidden />
            </button>
          </span>
        ) : null}
      </div>
      {open ? (
        <div className={styles.details}>
          <CheckList checks={milestone.checks} />
          <Parts parts={parts} />
          <Standing milestone={milestone} />
        </div>
      ) : null}
      {mode === "remove" ? (
        <div className={styles.confirm} role="alert">
          <span>Remove it?{owner === undefined ? "" : ` ${owner} will be told.`}</span>
          <Button variant="ghost" className={styles.small} onClick={() => setMode("view")}>
            Keep
          </Button>
          <Button variant="danger" className={styles.small} onClick={remove}>
            Remove
          </Button>
        </div>
      ) : null}
    </li>
  );
}

// The task's one plan: what is reached, what is worked on and by whom, and what comes next (D-95).
export function MilestoneList({
  taskId,
  milestones,
  owner,
  editable,
  finished,
}: {
  taskId: string;
  milestones: readonly MilestoneRecord[];
  owner: string | undefined;
  editable: boolean;
  finished: boolean;
}) {
  const parts = useParts(taskId);
  const [unfolded, setUnfolded] = useState(false);
  const partsOf = (id: string | undefined) => parts.filter((part) => part.milestoneId === id);
  const open = milestones.filter((one) => one.status !== "met");
  const busy = new Set(
    finished
      ? []
      : open
          .filter(
            (one) => one.checking || partsOf(one.id).some((part) => part.status === "working"),
          )
          .map((one) => one.id),
  );
  if (busy.size === 0 && !finished && open[0] !== undefined) busy.add(open[0].id);
  const met = milestones.filter((one) => one.status === "met");
  const folds = met.length > FOLD_PAST;
  const row = (milestone: MilestoneRecord, state: MilestoneState) => (
    <Milestone
      key={milestone.id}
      milestone={milestone}
      parts={partsOf(milestone.id)}
      state={state}
      editable={editable}
      owner={owner}
    />
  );
  const known = new Set(milestones.map((one) => one.id));
  // Handed out for no milestone, or for one removed since.
  const other = parts.filter((part) => !known.has(part.milestoneId ?? ""));
  return (
    <>
      <ol className={styles.list}>
        {folds ? (
          <li>
            <button
              type="button"
              className={styles.fold}
              aria-expanded={unfolded}
              onClick={() => setUnfolded(!unfolded)}
            >
              <MilestoneMark state="met" />
              {met.length} reached
              <ChevronRight size={14} className={styles.chevron} aria-hidden />
            </button>
          </li>
        ) : null}
        {folds && !unfolded ? null : met.map((one) => row(one, "met"))}
        {open.map((one) =>
          row(one, busy.has(one.id) ? "now" : one.status === "not_met" ? "bad" : "todo"),
        )}
        {milestones.length === 0 && !finished ? (
          <li className={styles.none}>{owner ?? "The agent"} is planning them</li>
        ) : null}
      </ol>
      {editable ? <AddMilestone onAdd={(outcome) => api.addMilestone(taskId, outcome)} /> : null}
      {other.length === 0 ? null : (
        <section className={styles.other}>
          <h3>Other work</h3>
          <Parts parts={other} />
        </section>
      )}
    </>
  );
}
