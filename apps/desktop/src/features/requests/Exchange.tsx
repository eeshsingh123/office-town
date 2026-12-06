import type { ExchangeLine } from "@office-town/contract";
import { Check, MessageCircleQuestionMark } from "lucide-react";
import { Fragment } from "react";
import styles from "./Exchange.module.css";

// What an agent asked and what the user answered (D-148, D-150), the same in Feed and Needs you.
// Compact, for Feed: tighter, and clamped with the full text on hover.
export function Exchange({
  lines,
  more,
  size = "full",
  className,
}: {
  lines: readonly ExchangeLine[];
  more?: number | undefined;
  size?: "full" | "compact";
  className?: string | undefined;
}) {
  const full = size === "full";
  return (
    <dl className={`${styles.exchange} ${className ?? ""}`} data-size={size}>
      {lines.map((line, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: lines have no other identity
        <Fragment key={index}>
          <div className={`${styles.line} ${styles.asked}`}>
            <dt className={styles.label}>
              {full ? <MessageCircleQuestionMark size={14} aria-hidden /> : null}
              {lines.length === 1 ? "Asked" : `Asked ${index + 1} of ${lines.length}`}
            </dt>
            <dd className={styles.askedText} title={full ? undefined : line.asked}>
              {line.asked}
            </dd>
          </div>
          <div className={styles.line}>
            <dt className={styles.label}>
              {full ? <Check size={14} aria-hidden /> : null}
              Your answer
            </dt>
            <dd className={styles.answerText} title={full ? undefined : line.answer}>
              {line.answer}
            </dd>
          </div>
        </Fragment>
      ))}
      {more === undefined ? null : (
        <div className={styles.more}>
          {more} more {more === 1 ? "answer" : "answers"} in the task
        </div>
      )}
    </dl>
  );
}
