import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { Popover } from "radix-ui";
import menu from "../../ui/Menu.module.css";
import { SwitchRow } from "../../ui/Switch.tsx";
import { UPDATES } from "../task/task-options.ts";
import { SendResultRow } from "../updates/SendResultRow.tsx";
import styles from "./Composer.module.css";

interface Choice {
  on: boolean;
  onChange: (on: boolean) => void;
}

// Where this task's news goes, starting from the default in Settings.
export function OptionsChip({
  updates,
  sendResult,
}: {
  updates: Choice;
  // Left out for an automation, whose Rules say where its results go.
  sendResult?: Choice;
}) {
  const on = [
    ...(updates.on ? [UPDATES.label] : []),
    ...(sendResult?.on === true ? ["Send result"] : []),
  ];
  const label = on.length === 0 ? "Updates" : on.join(" & ");
  return (
    <Popover.Root>
      <Popover.Trigger
        className={`${styles.chip} ${on.length === 0 ? styles.chipOff : ""}`}
        title="What you hear about this task"
      >
        <SlidersHorizontal size={14} aria-hidden />
        <span className={styles.chipText}>{label}</span>
        <ChevronDown size={13} aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className={`${menu.surface} ${styles.optionsMenu}`}
          align="start"
          sideOffset={6}
        >
          <SwitchRow {...UPDATES} {...updates} />
          {sendResult === undefined ? null : <SendResultRow {...sendResult} />}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
