import type { UserRequestEvent } from "@office-town/contract";
import { CircleHelp, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { requestKey } from "../../trace/trace.ts";
import { useNow } from "../../ui/use-now.ts";
import { ChecklistCard } from "../checks/ChecklistCard.tsx";
import { AppLogo } from "../connectors/AppLogo.tsx";
import { appAskLabel, appAskOf, ConnectorAskBody } from "../connectors/ConnectorAsk.tsx";
import { PlanCard } from "../plan/PlanCard.tsx";
import { commandOf } from "../steps/StepInput.tsx";
import { askWords } from "./ask-words.ts";
import { PermissionBody } from "./PermissionBody.tsx";
import { ProposalCard } from "./ProposalCard.tsx";
import { QuestionBody } from "./QuestionBody.tsx";
import styles from "./RequestCard.module.css";
import { RetryCard } from "./RetryCard.tsx";

interface RequestCardProps {
  event: UserRequestEvent;
  // Where the card stands apart from its trace.
  context?: ReactNode;
}

export function useMinutesSince(timestamp: string): number {
  return Math.max(0, Math.floor((useNow() - Date.parse(timestamp)) / 60_000));
}

// The same card in its trace and in the Needs you queue.
export function RequestCard({ event, context }: RequestCardProps) {
  if (event.type === "proposal.requested") return <ProposalCard event={event} context={context} />;
  if (event.type === "plan.requested") return <PlanCard event={event} context={context} />;
  if (event.type === "checklist.requested") {
    return <ChecklistCard event={event} context={context} />;
  }
  if (event.type === "retry.requested") return <RetryCard event={event} context={context} />;
  return <AskCard event={event} context={context} />;
}

type AskEvent = Extract<UserRequestEvent, { type: "permission.requested" | "question.requested" }>;

function AskCard({ event, context }: { event: AskEvent; context?: ReactNode }) {
  const minutes = useMinutesSince(event.timestamp);
  const permission = event.type === "permission.requested";
  const words = event.type === "permission.requested" ? askWords(event) : undefined;
  const app = appAskOf(event);
  return (
    <article
      id={requestKey(event.payload.requestId)}
      className={`${styles.card} ${permission ? "" : styles.question}`}
      aria-label={permission ? "Permission request" : "Question"}
    >
      <div className={styles.head}>
        {app !== undefined ? (
          <AppLogo app={app.server} size="sm" />
        ) : permission ? (
          <ShieldCheck size={16} aria-hidden />
        ) : (
          <CircleHelp size={16} aria-hidden />
        )}
        <strong className={styles.asks}>
          {event.type === "permission.requested" && commandOf(event.payload.input) !== undefined ? (
            "Wants to run a command"
          ) : words !== undefined ? (
            <>
              {words.asks} {words.code ? <code>{words.about}</code> : words.about}
            </>
          ) : app !== undefined ? (
            appAskLabel(app)
          ) : event.type === "permission.requested" ? (
            event.payload.title
          ) : (
            "Asks you a question"
          )}
        </strong>
        <span className={styles.since}>
          {minutes === 0 ? "just now" : `waiting ${minutes} min`}
        </span>
      </div>
      {event.type === "permission.requested" && app !== undefined ? (
        <ConnectorAskBody event={event} context={context} />
      ) : event.type === "permission.requested" ? (
        <PermissionBody event={event} context={context} />
      ) : (
        <QuestionBody event={event} context={context} />
      )}
    </article>
  );
}
