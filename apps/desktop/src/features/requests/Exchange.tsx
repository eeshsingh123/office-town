import type { ExchangeLine } from "@office-town/contract";
import styles from "./Exchange.module.css";

// What an agent asked and what the user answered (D-148), the same in Feed and Needs you.
export function Exchange({
  lines,
  more,
  className,
}: {
  lines: readonly ExchangeLine[];
  more?: number | undefined;
  className?: string | undefined;
}) {
  return (
    <dl className={`${styles.exchange} ${className ?? ""}`}>
      {lines.map((line, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: lines have no other identity
        <div key={index} className={styles.line}>
          <dt className={styles.asked} title={line.asked}>
            {line.asked}
          </dt>
          <dd className={styles.answer}>
            <span className={styles.you}>You</span>
            <span className={styles.answerText}>{line.answer}</span>
          </dd>
        </div>
      ))}
      {more === undefined ? null : (
        <p className={styles.more}>
          {more} more {more === 1 ? "answer" : "answers"} in the task
        </p>
      )}
    </dl>
  );
}
