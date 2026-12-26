import { Leaf } from "lucide-react";
import { useId } from "react";
import styles from "./Marks.module.css";

export interface Count {
  done: number;
  all: number;
}

const DIAMOND =
  "M6.8 2a1.7 1.7 0 0 1 2.4 0L14 6.8a1.7 1.7 0 0 1 0 2.4L9.2 14a1.7 1.7 0 0 1-2.4 0L2 9.2a1.7 1.7 0 0 1 0-2.4z";

export type MilestoneState = "todo" | "now" | "met" | "bad";

// The one shape for milestones: ticked once reached, with a core while it is worked on.
export function MilestoneMark({
  state = "todo",
  size = 16,
}: {
  state?: MilestoneState;
  size?: number;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      className={`${styles.milestone} ${styles[state]}`}
      fill="none"
      aria-hidden
    >
      <path
        d={DIAMOND}
        stroke="currentColor"
        strokeWidth={1.5}
        fill={state === "met" ? "currentColor" : "none"}
      />
      {state === "met" ? (
        <path
          d="m5.4 8.2 1.8 1.8 3.4-3.7"
          className={styles.tick}
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
      {state === "now" ? <path d="M8 5.2 10.8 8 8 10.8 5.2 8z" fill="currentColor" /> : null}
      {state === "bad" ? (
        <path
          d="m6.3 6.3 3.4 3.4m0-3.4L6.3 9.7"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinecap="round"
        />
      ) : null}
    </svg>
  );
}

// The same shape for a whole plan, filling as its milestones are reached.
function PlanMark({ done, all, size }: Count & { size: number }) {
  const id = useId();
  if (all > 0 && done === all) return <MilestoneMark state="met" size={size} />;
  const level = all === 0 ? 0 : done / all;
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      className={`${styles.milestone} ${styles.now}`}
      aria-hidden
    >
      <defs>
        <linearGradient id={id} x1="0" y1="1" x2="0" y2="0">
          <stop offset={level} stopColor="currentColor" stopOpacity={0.55} />
          <stop offset={level} stopColor="currentColor" stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={DIAMOND} stroke="currentColor" strokeWidth={1.5} fill={`url(#${id})`} />
    </svg>
  );
}

// How far a plan is, wherever it is shown.
export function MilestoneCount({ done, all, size = 15 }: Count & { size?: number }) {
  const words = `${done} of ${all} milestones reached`;
  return (
    <span className={styles.mark} role="img" aria-label={words} title={words}>
      <PlanMark done={done} all={all} size={size} />
      {done}/{all}
    </span>
  );
}

export function EfficientMark({ size = 15 }: { size?: number }) {
  return (
    <span className={styles.mark} role="img" aria-label="Efficient mode" title="Efficient mode">
      <Leaf size={size} className={styles.leaf} aria-hidden />
    </span>
  );
}

// What a team or a task runs with, as marks; nothing shows for what is off.
export function ModeMarks({
  milestones,
  efficient,
  count,
  size = 15,
}: {
  milestones: boolean;
  efficient: boolean;
  // Of the work it is on now.
  count?: Count | undefined;
  size?: number;
}) {
  if (!milestones && !efficient && count === undefined) return null;
  return (
    <span className={styles.marks}>
      {count !== undefined ? (
        <MilestoneCount {...count} size={size} />
      ) : milestones ? (
        <span className={styles.mark} role="img" aria-label="Milestones" title="Milestones">
          <MilestoneMark size={size} />
        </span>
      ) : null}
      {efficient ? <EfficientMark size={size} /> : null}
    </span>
  );
}
