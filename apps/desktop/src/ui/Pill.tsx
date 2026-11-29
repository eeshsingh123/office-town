import type { ReactNode } from "react";
import styles from "./Pill.module.css";

export type PillTone = "ok" | "warn" | "bad" | "muted" | "accent" | "review";

// One status chip, such as Ready, At limit or a run's Failed. Sentence case, shown once per row
// or screen.
export function Pill({ tone, children }: { tone: PillTone; children: ReactNode }) {
  return <span className={`${styles.pill} ${styles[tone]}`}>{children}</span>;
}
