import { api } from "../../api/client.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { Button } from "../../ui/Button.tsx";
import { useAnswer } from "../requests/answer.ts";
import styles from "./AskLine.module.css";
import { type Ask, waitedFor } from "./queue.ts";

// Who asks and for what: the words of the request first, then the person, task and wait.
export function AskWords({
  ask,
  now,
  showTask = true,
}: {
  ask: Ask;
  now: number;
  showTask?: boolean;
}) {
  return (
    <>
      <Avatar name={ask.agentName} colour={ask.agentColour ?? "#8f897f"} size={28} />
      <span className={styles.text}>
        <span className={styles.title} data-whole={ask.quick}>
          {ask.title} {ask.code ? <code>{ask.detail}</code> : null}
        </span>
        <span className={styles.meta}>
          <span className={styles.who}>{ask.agentName}</span>
          {showTask ? <span className={styles.task}>{ask.taskName}</span> : null}
          {ask.code || ask.detail === undefined ? null : (
            <span className={styles.detail}>{ask.detail}</span>
          )}
          <span className={styles.age}>{waitedFor(ask.askedAt, now)}</span>
        </span>
      </span>
    </>
  );
}

const optionOf = (ask: Ask, kind: "allow_once" | "reject_once") =>
  ask.event.type === "permission.requested"
    ? ask.event.payload.options.find((option) => option.kind === kind)?.optionId
    : undefined;

// Allow and Deny where the row already shows the whole request; otherwise a way into it.
export function AskActions({ ask, onOpen }: { ask: Ask; onOpen: () => void }) {
  const { sending, error, run } = useAnswer();
  const allow = optionOf(ask, "allow_once");
  const deny = optionOf(ask, "reject_once");
  if (!ask.quick || allow === undefined || deny === undefined) {
    return (
      <Button className={styles.button} onClick={onOpen}>
        {ask.kind === "question" ? "Answer" : "Review"}
      </Button>
    );
  }
  const answer = (optionId: string) =>
    run(() =>
      api.command(ask.event.sessionId, {
        type: "answerPermission",
        requestId: ask.event.payload.requestId,
        optionId,
      }),
    );
  return (
    <span className={styles.actions}>
      {error === undefined ? null : (
        <span className={styles.error} role="alert">
          {error}
        </span>
      )}
      <Button
        variant="ghost"
        className={styles.button}
        disabled={sending}
        onClick={() => answer(deny)}
      >
        Deny
      </Button>
      <Button className={styles.button} disabled={sending} onClick={() => answer(allow)}>
        Allow
      </Button>
    </span>
  );
}
