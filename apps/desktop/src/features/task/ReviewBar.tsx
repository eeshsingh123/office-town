import { Check, Eye } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useState } from "react";
import type { Agent } from "../../store/agents.ts";
import { useApp } from "../../store/app-store.ts";
import { OPEN_CHECK, useChecks } from "../../store/checks.ts";
import { useKept } from "../../store/kept.ts";
import { markDone } from "../../store/reviewers.ts";
import { Button } from "../../ui/Button.tsx";
import menu from "../../ui/Menu.module.css";
import { viewKindOf } from "../outputs/kinds.ts";
import { openOutput } from "../outputs/OutputCards.tsx";
import { KindIcon } from "../outputs/Picture.tsx";
import { useAllResults } from "../outputs/use-task-outputs.ts";
import { statusOfTask } from "../tasks/task-list.ts";
import styles from "./ReviewBar.module.css";
import { FIXES_SENT, failingCount, sendFixes } from "./ReviewOffer.tsx";
import { ThingsToCheck } from "./ThingsToCheck.tsx";

// While the task is To review and no check is running. The header pill already says the status.
export function useReviewBarShown(taskId: string): boolean {
  const status = useApp((state) => statusOfTask(state, taskId));
  const latest = useChecks(taskId).at(-1);
  return status === "review" && (latest === undefined || !OPEN_CHECK.has(latest.status));
}

// The latest result, one click from the end of the work, with the rest behind it.
function Results({ taskId }: { taskId: string }) {
  const results = useAllResults(taskId);
  const [latest, ...others] = results;
  if (latest === undefined) return null;
  return (
    <>
      <button type="button" className={styles.result} onClick={() => openOutput(latest)}>
        <KindIcon kind={viewKindOf(latest.target)} size={16} />
        <span>{latest.title}</span>
      </button>
      {others.length === 0 ? null : (
        <DropdownMenu.Root>
          <DropdownMenu.Trigger className={styles.fact}>{others.length} more</DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              className={`${menu.surface} ${styles.others}`}
              side="top"
              align="start"
              sideOffset={10}
            >
              {others.map((output) => (
                <DropdownMenu.Item
                  key={output.id}
                  className={menu.item}
                  onSelect={() => openOutput(output)}
                >
                  <KindIcon kind={viewKindOf(output.target)} size={15} />
                  {output.title}
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      )}
    </>
  );
}

// The one place for what closes a task, on Work and on Outputs: the result and what to check in it,
// then Send for review, Send fixes after a failed check, and Mark done.
export function ReviewBar({
  agent,
  onReview,
  showsResult = true,
}: {
  agent: Agent;
  onReview: () => void;
  // Outputs already shows it above the bar.
  showsResult?: boolean;
}) {
  const shown = useReviewBarShown(agent.taskId);
  const checks = useChecks(agent.taskId);
  const sent = useKept(FIXES_SENT)[0];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!shown) return null;

  const act = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  };
  const result = checks.findLast((check) => check.status === "done");
  const failed = result === undefined || sent.includes(result.id) ? 0 : failingCount(result);
  const { checklist } = agent.task;

  return (
    <section className={styles.bar} aria-label="Review">
      <span className={styles.text}>
        {error === undefined ? (
          <>
            {showsResult ? <Results taskId={agent.taskId} /> : null}
            {failed > 0 && result !== undefined ? (
              <span className={styles.failed}>
                {failed} of {result.items.length} checks failed
              </span>
            ) : checklist === undefined ? null : (
              <ThingsToCheck checklist={checklist} />
            )}
          </>
        ) : (
          <span className={styles.error} role="alert">
            {error}
          </span>
        )}
      </span>
      <span className={styles.actions}>
        <Button variant="secondary" disabled={busy} onClick={onReview}>
          <Eye size={14} aria-hidden />
          Send for review
        </Button>
        {failed > 0 && result !== undefined ? (
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void act(() => sendFixes(result))}
          >
            Send fixes ({failed})
          </Button>
        ) : null}
        <Button
          className={styles.done}
          disabled={busy}
          onClick={() => void act(() => markDone(agent.taskId))}
        >
          <Check size={14} aria-hidden />
          Mark done
        </Button>
      </span>
    </section>
  );
}
