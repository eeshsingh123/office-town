import type { AgentRecord } from "@office-town/contract";
import { ArrowUp, Pin, PinOff, Users } from "lucide-react";
import { type FormEvent, useState } from "react";
import { api } from "../../api/client.ts";
import { nameOf } from "../../store/agent-names.ts";
import { select, useApp } from "../../store/app-store.ts";
import { useDraft } from "../../store/drafts.ts";
import { isOpen } from "../../store/records.ts";
import type { AgentState } from "../../trace/progress.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { Button } from "../../ui/Button.tsx";
import { ConfirmButton } from "../../ui/ConfirmDialog.tsx";
import { chipRole, RoleChip } from "../../ui/RoleChip.tsx";
import { stopPickedAsk } from "../task/stop-asks.ts";
import { AgentCard, STATE_ORDER, toReview } from "./AgentCard.tsx";
import type { FloorAgent } from "./Floor.tsx";
import { GroupTaskDialog, type Pickable } from "./GroupTaskDialog.tsx";
import styles from "./Office.module.css";
import { pin, unpin, usePinned } from "./pins.ts";

const AT_WORK: AgentState[] = ["working", "starting", "background", "waiting"];

const SUMMARY: { label: string; states: AgentState[]; tone: string }[] = [
  { label: "needs you", states: ["waiting"], tone: "chipNeedsYou" },
  { label: "working", states: ["working", "starting", "background"], tone: "" },
  { label: "failed", states: ["failed"], tone: "chipFailed" },
  { label: "stopped", states: ["interrupted", "stopped"], tone: "chipQuiet" },
  { label: "free", states: ["idle", "done"], tone: "chipQuiet" },
];

// Members that have never worked count as free.
function Summary({ members, fresh }: { members: FloorAgent[]; fresh: number }) {
  return (
    <div className={styles.summary}>
      {SUMMARY.map(({ label, states, tone }) => {
        const count =
          members.filter((member) => states.includes(member.state)).length +
          (label === "free" ? fresh : 0);
        if (count === 0) return null;
        return (
          <span key={label} className={`${styles.summaryChip} ${tone ? styles[tone] : ""}`}>
            {count} {label}
          </span>
        );
      })}
    </div>
  );
}

// A member with no task yet: no card, as a card follows a session.
function FreshRow({ record }: { record: AgentRecord }) {
  const role = chipRole(record.role, nameOf(record));
  return (
    <div className={styles.freshRow}>
      <Avatar name={nameOf(record)} colour={record.colour} size={28} />
      <span className={styles.freshText}>
        <span className={styles.freshName}>
          <strong>{nameOf(record)}</strong>
          {role === undefined ? null : <RoleChip role={role} colour={record.colour} />}
        </span>
        <span className={styles.freshDetail}>Not started yet</span>
      </span>
    </div>
  );
}

// No "approve all": each ask is read and answered on its own. `fresh` holds picked members that
// have never worked: they can join a group task, but have no chat to message yet.
export function GroupPanel({ members, fresh }: { members: FloorAgent[]; fresh: string[] }) {
  const [text, setText] = useDraft("message-all", "");
  const [error, setError] = useState<string>();
  const [giving, setGiving] = useState(false);
  const chiefId = useApp((state) => state.chiefId);
  const pinned = usePinned();
  const records = useApp((state) => state.agents);
  const freshRecords = fresh.flatMap((id) => records[id] ?? []);
  const total = members.length + freshRecords.length;
  const ids = [...members.map(({ agent }) => agent.id), ...freshRecords.map(({ id }) => id)];
  const allPinned = ids.every((id) => pinned.includes(id));
  const atWork = members.filter(
    ({ agent, state }) => isOpen(agent.latest) && AT_WORK.includes(state),
  );
  // The chief and reviewers stay out of a group task.
  const pickable: Pickable[] = [
    ...members.map(({ agent }) => ({ record: agent.record, agent })),
    ...freshRecords.map((record) => ({ record })),
  ].filter(({ record }) => record.id !== chiefId && record.guest !== true);
  const sorted = members.toSorted(
    (a, b) =>
      STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state) ||
      Number(toReview(b.agent, b.state)) - Number(toReview(a.agent, a.state)),
  );

  const report = (results: PromiseSettledResult<unknown>[], verb: string) => {
    const failed = results.filter((result) => result.status === "rejected").length;
    setError(
      failed === 0 ? undefined : `${failed} of ${results.length} agents could not be ${verb}.`,
    );
  };
  // Busy ones get it now; finished ones take it up in their last task.
  const messageAll = async (event: FormEvent) => {
    event.preventDefault();
    const message = text.trim();
    if (message === "") return;
    setText("");
    report(
      await Promise.allSettled(members.map(({ agent }) => api.messageAgent(agent.id, message))),
      "reached",
    );
  };
  const stopAll = async () =>
    report(
      await Promise.allSettled(atWork.map(({ agent }) => api.stop(agent.latest.id))),
      "stopped",
    );

  return (
    <aside className={styles.panel} aria-label={`${total} selected agents`}>
      <div className={styles.groupHeader}>
        <div className={styles.groupTitle}>
          <strong>{total} agents</strong>
          <Button variant="ghost" onClick={() => select([])}>
            Clear
          </Button>
        </div>
        <Summary members={members} fresh={freshRecords.length} />
      </div>
      <div className={styles.groupCards}>
        {sorted.map(({ agent, group }) => (
          <AgentCard key={agent.id} agentId={agent.id} where={group || undefined} />
        ))}
        {freshRecords.map((record) => (
          <FreshRow key={record.id} record={record} />
        ))}
      </div>
      <div className={styles.groupFooter}>
        {members.length === 0 ? null : (
          <form className={styles.messageAll} onSubmit={messageAll}>
            <label htmlFor="message-all" className="visually-hidden">
              Message every selected agent
            </label>
            <textarea
              id="message-all"
              rows={1}
              value={text}
              placeholder={`Message ${members.length === total ? "all " : ""}${members.length}`}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  void messageAll(event);
                }
              }}
            />
            <Button
              type="submit"
              variant="primary"
              icon
              aria-label="Message all"
              disabled={text.trim() === ""}
            >
              <ArrowUp size={16} aria-hidden />
            </Button>
          </form>
        )}
        <div className={styles.panelActions}>
          {pickable.length >= 2 ? (
            <Button onClick={() => setGiving(true)}>
              <Users size={14} aria-hidden />
              Give them a task
            </Button>
          ) : null}
          <Button variant="ghost" onClick={() => (allPinned ? unpin(ids) : pin(ids))}>
            {allPinned ? <PinOff size={14} aria-hidden /> : <Pin size={14} aria-hidden />}
            {allPinned ? "Unpin" : "Pin"}
          </Button>
          {atWork.length === 0 ? null : (
            <ConfirmButton variant="ghost" ask={stopPickedAsk(atWork.length, stopAll)}>
              Stop {atWork.length} at work
            </ConfirmButton>
          )}
        </div>
        {error === undefined ? null : (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>
      {giving ? <GroupTaskDialog members={pickable} onOpenChange={setGiving} /> : null}
    </aside>
  );
}
