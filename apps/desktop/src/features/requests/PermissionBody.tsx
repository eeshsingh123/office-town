import type { PermissionOption, UserRequestEvent } from "@office-town/contract";
import { type FormEvent, type ReactNode, useState } from "react";
import { api } from "../../api/client.ts";
import { useApp } from "../../store/app-store.ts";
import { clearDrafts, useDraft } from "../../store/drafts.ts";
import { type Keep, useKept } from "../../store/kept.ts";
import { Button } from "../../ui/Button.tsx";
import { commandOf, StepInput } from "../steps/StepInput.tsx";
import { useAnswer } from "./answer.ts";
import { askWords } from "./ask-words.ts";
import styles from "./RequestCard.module.css";

type PermissionEvent = Extract<UserRequestEvent, { type: "permission.requested" }>;

// Shown until the first approval is answered.
const EXPLAINED: Keep<boolean> = { name: "approvals.explained", lasts: "saved", start: false };

// What the provider says about the ask, such as a command's description.
function whyOf(input: unknown): string | undefined {
  if (input === null || typeof input !== "object") return undefined;
  const { description, reason } = input as Record<string, unknown>;
  return [description, reason].find(
    (text): text is string => typeof text === "string" && text !== "",
  );
}

// "Always allow" says nothing of what it covers, so it is offered only where its label does.
const saysWhat = (option: PermissionOption) =>
  option.kind === "allow_always" && !/^(always allow|allow always)$/i.test(option.label.trim());

export function PermissionBody({ event, context }: { event: PermissionEvent; context: ReactNode }) {
  const { sending, error, run } = useAnswer();
  const [explained, setExplained] = useKept(EXPLAINED);
  const [telling, setTelling] = useState(false);
  const [instead, setInstead] = useDraft(`request.${event.id}.instead`, "");
  const session = useApp((state) => state.sessions[event.sessionId]);
  const { requestId, input, options } = event.payload;
  const words = askWords(event);
  const why = whyOf(input);
  const allow = options.find((option) => option.kind === "allow_once") ?? options[0];
  const always = options.find(saysWhat);
  const deny = options.find((option) => option.kind === "reject_once");
  const answer = (option: PermissionOption, message = "") =>
    run(async () => {
      await api.command(event.sessionId, {
        type: "answerPermission",
        requestId,
        optionId: option.optionId,
      });
      setExplained(true);
      if (message === "" || session === undefined) return;
      await api.messageAgent(session.agentId, message, session.taskId);
      clearDrafts(`request.${event.id}`);
    });
  const denyWith = (submitted: FormEvent) => {
    submitted.preventDefault();
    if (deny !== undefined && instead.trim() !== "") void answer(deny, instead.trim());
  };
  return (
    <div className={styles.body}>
      {context}
      {why === undefined ? null : <p className={styles.why}>{why}</p>}
      <StepInput input={input} words={commandOf(input) === undefined ? words : undefined} />
      {telling ? (
        <form className={styles.instead} onSubmit={denyWith}>
          <textarea
            className={styles.own}
            // biome-ignore lint/a11y/noAutofocus: the user just asked to type here
            autoFocus
            rows={1}
            aria-label="What it should do instead"
            placeholder="What should it do instead?"
            value={instead}
            onChange={(change) => setInstead(change.target.value)}
            onKeyDown={(key) => {
              if (key.key === "Escape") setTelling(false);
              if (key.key !== "Enter" || key.shiftKey) return;
              key.preventDefault();
              key.currentTarget.form?.requestSubmit();
            }}
          />
          <div className={styles.buttons}>
            <Button type="submit" variant="primary" disabled={sending || instead.trim() === ""}>
              Deny and send
            </Button>
            <Button variant="ghost" disabled={sending} onClick={() => setTelling(false)}>
              Back
            </Button>
          </div>
        </form>
      ) : (
        <div className={styles.buttons}>
          {allow === undefined ? null : (
            <Button variant="primary" disabled={sending} onClick={() => answer(allow)}>
              Allow
            </Button>
          )}
          {always === undefined ? null : (
            <Button disabled={sending} onClick={() => answer(always)}>
              {always.label}
            </Button>
          )}
          {deny === undefined ? null : (
            <>
              <Button disabled={sending} onClick={() => answer(deny)}>
                Deny
              </Button>
              <Button variant="ghost" disabled={sending} onClick={() => setTelling(true)}>
                Deny and say what to do instead
              </Button>
            </>
          )}
        </div>
      )}
      {explained ? null : (
        <p className={styles.explain}>
          This task asks you before it changes a file or runs a command. To be asked less, pick Auto
          under the message box.
        </p>
      )}
      {error === undefined ? null : (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
