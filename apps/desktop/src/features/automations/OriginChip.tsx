import type { TaskRecord } from "@office-town/contract";
import { CalendarClock } from "lucide-react";
import { navigate } from "../../store/app-store.ts";
import { useAutomation } from "../../store/automations.ts";
import { Parts } from "../../ui/Parts.tsx";
import styles from "./Automations.module.css";

// Who started a task, as its own chip beside the status: "Weekly posts plan, run 15", or "Invoices,
// check" for an automation's look. A task the user started shows none; a deleted automation's name
// stays, without a link.
export function OriginChip({ task }: { task: TaskRecord }) {
  const origin =
    task.origin?.kind === "automation" || task.origin?.kind === "check" ? task.origin : undefined;
  const automation = useAutomation(origin?.automationId ?? "");
  if (origin === undefined) return null;
  // The automation's name, then which run, apart (D-170).
  const text = (
    <Parts
      parts={[
        automation?.name ?? origin.name,
        origin.kind === "check" ? "Check" : `Run ${origin.run}`,
      ]}
    />
  );
  if (automation === undefined) {
    return (
      <span className={styles.chip} title="Started by an automation that was deleted">
        <CalendarClock size={13} aria-hidden />
        {text}
      </span>
    );
  }
  return (
    <button
      type="button"
      className={`${styles.chip} ${styles.chipLink}`}
      title="Started by this automation"
      onClick={() => navigate({ name: "automation", automationId: origin.automationId })}
    >
      <CalendarClock size={13} aria-hidden />
      {text}
    </button>
  );
}
