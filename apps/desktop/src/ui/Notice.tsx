import { CircleAlert, Info, type LucideIcon, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./Notice.module.css";

type Tone = "warn" | "info" | "bad";

const ICONS: Record<Tone, LucideIcon> = { warn: TriangleAlert, info: Info, bad: CircleAlert };

interface NoticeProps {
  // Warn: something to fix before it works. Bad: it failed. Info: worth knowing, nothing to fix.
  tone?: Tone;
  // The cause, plainly: "Gmail is not set up yet".
  title: string;
  // What it means and where it is fixed, in a sentence or two.
  children?: ReactNode;
  // The buttons that fix it, under the text so they fit a narrow side column.
  actions?: ReactNode;
}

// A box that tells the user something blocks or limits what they are doing, and how to fix it.
export function Notice({ tone = "warn", title, children, actions }: NoticeProps) {
  const Icon = ICONS[tone];
  return (
    <div className={`${styles.notice} ${styles[tone]}`} role={tone === "bad" ? "alert" : "status"}>
      <span className={styles.icon} aria-hidden>
        <Icon size={15} />
      </span>
      <div className={styles.text}>
        <p className={styles.title}>{title}</p>
        {children === undefined ? null : <div className={styles.body}>{children}</div>}
        {actions === undefined ? null : <div className={styles.actions}>{actions}</div>}
      </div>
    </div>
  );
}
