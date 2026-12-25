import type { AgentRecord } from "@office-town/contract";
import { Dialog } from "radix-ui";
import { type FormEvent, useState } from "react";
import { api } from "../../api/client.ts";
import { nameOf } from "../../store/agent-names.ts";
import type { Agent } from "../../store/agents.ts";
import { navigate, useApp } from "../../store/app-store.ts";
import { useDraft } from "../../store/drafts.ts";
import { track } from "../../store/live.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { Button } from "../../ui/Button.tsx";
import dialog from "../../ui/Dialog.module.css";
import { DialogContent } from "../../ui/DialogContent.tsx";
import { ModelTag } from "../profiles/ModelTag.tsx";
import { WorkspacePicker } from "../workspaces/WorkspacePicker.tsx";
import { isBusy } from "./AgentCard.tsx";
import styles from "./GroupTaskDialog.module.css";

// A member that has never worked has no `agent`, and is free.
export interface Pickable {
  record: AgentRecord;
  agent?: Agent;
}

const busyOf = (one: Pickable) => one.agent !== undefined && isBusy(one.agent);

interface PickProps {
  record: AgentRecord;
  lead: boolean;
  busy: boolean;
  onPick: () => void;
}

function Pick({ record, lead, busy, onPick }: PickProps) {
  const role = busy ? "Busy" : lead ? "Lead" : undefined;
  return (
    <button
      type="button"
      className={`${styles.pick} ${lead ? styles.lead : ""}`}
      aria-pressed={lead}
      disabled={busy}
      onClick={onPick}
    >
      <Avatar name={nameOf(record)} colour={record.colour} size={24} />
      <span className={styles.pickText}>
        <strong>{nameOf(record)}</strong>
        <span className={styles.pickMeta}>
          <ModelTag settings={record.settings} />
          {role === undefined ? null : <span className={styles.pickRole}>{role}</span>}
        </span>
      </span>
    </button>
  );
}

interface GroupTaskDialogProps {
  // The chief and reviewers are left out by the caller.
  members: Pickable[];
  onOpenChange: (open: boolean) => void;
}

// One task for agents picked on the floor: one leads, the free others work under it (D-63).
export function GroupTaskDialog({ members, onOpenChange }: GroupTaskDialogProps) {
  const departments = useApp((state) => state.departments);
  const free = members.filter((one) => !busyOf(one)).map(({ record }) => record);
  const [leadId, setLeadId] = useState(free[0]?.id);
  const lead = members.find(({ record }) => record.id === leadId);
  const workers = free.filter(({ id }) => id !== leadId);
  // Where the lead works already: its department's workspace, or its last task's.
  const leadWorkspace = (one: Pickable | undefined) =>
    (one?.record.departmentId === undefined
      ? undefined
      : departments[one.record.departmentId]?.workspaceId) ?? one?.agent?.task.workspaceId;
  const [workspaceId, setWorkspaceId] = useState(() => leadWorkspace(lead));
  const [goal, setGoal] = useDraft("group-task", "");
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string>();
  const ready =
    lead !== undefined && workers.length > 0 && workspaceId !== undefined && goal.trim() !== "";

  const pickLead = (one: Pickable) => {
    setLeadId(one.record.id);
    setWorkspaceId((current) => leadWorkspace(one) ?? current);
  };
  const start = async (event: FormEvent) => {
    event.preventDefault();
    if (lead === undefined || workspaceId === undefined || !ready || starting) return;
    setStarting(true);
    setError(undefined);
    try {
      const session = await api.startTeamTask({
        goal: goal.trim(),
        team: {
          leadAgentId: lead.record.id,
          workerAgentIds: workers.map(({ id }) => id),
          workspaceId,
        },
      });
      await track(session.taskId);
      setGoal("");
      onOpenChange(false);
      navigate({ name: "task", taskId: session.taskId });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      setStarting(false);
    }
  };

  return (
    <Dialog.Root open onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={dialog.overlay} />
        <DialogContent className={`${dialog.content} ${styles.dialog}`}>
          <form className={dialog.form} onSubmit={start}>
            <Dialog.Title className={dialog.title}>New task for {free.length} agents</Dialog.Title>
            <Dialog.Description className={dialog.description}>
              Pick who leads. The lead plans and hands parts to the others.
            </Dialog.Description>
            <div className={styles.picks}>
              {members.map((one) => (
                <Pick
                  key={one.record.id}
                  record={one.record}
                  lead={one.record.id === leadId}
                  busy={busyOf(one)}
                  onPick={() => pickLead(one)}
                />
              ))}
            </div>
            {workers.length === 0 ? (
              <p className={dialog.error}>Pick at least two idle agents.</p>
            ) : null}
            <label className={dialog.label}>
              Task
              <textarea
                className={styles.goal}
                value={goal}
                placeholder="Describe the task"
                onChange={(event) => setGoal(event.target.value)}
              />
            </label>
            <WorkspacePicker value={workspaceId} onChange={setWorkspaceId} />
            {error === undefined ? null : (
              <p className={dialog.error} role="alert">
                {error}
              </p>
            )}
            <div className={dialog.actions}>
              <Dialog.Close asChild>
                <Button variant="ghost" onClick={() => setGoal("")}>
                  Cancel
                </Button>
              </Dialog.Close>
              <Button type="submit" variant="primary" disabled={!ready} busy={starting}>
                Start task
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
