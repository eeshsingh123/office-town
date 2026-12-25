import type { AnswerPermissionsResult } from "@office-town/contract";
import { AlertDialog } from "radix-ui";
import { useState } from "react";
import { Button } from "../../ui/Button.tsx";
import dialog from "../../ui/Dialog.module.css";
import { AlertContent } from "../../ui/DialogContent.tsx";
import styles from "./NeedsYouView.module.css";
import type { Ask } from "./queue.ts";

export interface BulkAnswer {
  decision: "allow" | "reject";
  // Approvals only.
  asks: Ask[];
  // "filtered", "selected", or a group's name.
  scope: string;
}

interface BulkConfirmProps {
  answer: BulkAnswer | undefined;
  send: (answer: BulkAnswer) => Promise<AnswerPermissionsResult>;
  onCancel: () => void;
  onDone: (decision: BulkAnswer["decision"], answered: number, skipped: number) => void;
}

export function BulkConfirm({ answer, send, onCancel, onDone }: BulkConfirmProps) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();
  if (answer === undefined) return null;
  const { decision, asks, scope } = answer;
  const count = asks.length;
  const verb = decision === "allow" ? "Allow" : "Deny";
  const tasks = new Set(asks.map((ask) => ask.taskId)).size;
  const departments = [
    ...new Set(asks.flatMap((ask) => (ask.departmentId === undefined ? [] : [ask.departmentName]))),
  ];
  const where =
    scope === "filtered"
      ? "Every request that matches your filters."
      : scope === "selected"
        ? "The requests you selected."
        : `Every request waiting in ${scope}.`;
  const confirm = async () => {
    setSending(true);
    setError(undefined);
    try {
      const result = await send(answer);
      onDone(decision, result.answered, result.skipped);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setSending(false);
    }
  };
  return (
    <AlertDialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !sending) onCancel();
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className={dialog.overlay} />
        <AlertContent className={dialog.content}>
          <AlertDialog.Title className={dialog.title}>
            {verb} {count === 1 ? "1 request" : `${count} requests`}?
          </AlertDialog.Title>
          <AlertDialog.Description className={dialog.description}>
            {where}{" "}
            {decision === "allow" ? "Each agent continues right away." : "Each agent is told no."}
          </AlertDialog.Description>
          <ul className={styles.breakdown}>
            {asks.map((ask) => (
              <li key={ask.key}>
                <span className={styles.asked}>{ask.title}</span>
                {ask.detail === undefined ? null : ask.code ? (
                  <code>{ask.detail}</code>
                ) : (
                  <span>{ask.detail}</span>
                )}
                <span className={styles.askedBy}>{ask.agentName}</span>
              </li>
            ))}
          </ul>
          <p className={styles.levelNote}>
            Across {tasks === 1 ? "1 task" : `${tasks} tasks`}
            {departments.length === 0
              ? ""
              : ` in ${departments.length > 3 ? `${departments.length} departments` : departments.join(", ")}`}
            .
          </p>
          {error === undefined ? null : (
            <p className={dialog.error} role="alert">
              {error}
            </p>
          )}
          <div className={dialog.actions}>
            <AlertDialog.Cancel asChild>
              <Button variant="ghost" disabled={sending}>
                Cancel
              </Button>
            </AlertDialog.Cancel>
            <Button variant="primary" disabled={sending} onClick={() => void confirm()}>
              {verb} {count}
            </Button>
          </div>
        </AlertContent>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
