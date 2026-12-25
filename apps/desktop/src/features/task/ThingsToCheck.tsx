import type { TaskRecord } from "@office-town/contract";
import { ListChecks } from "lucide-react";
import { Popover } from "radix-ui";
import { nameOf } from "../../store/agent-names.ts";
import { useApp } from "../../store/app-store.ts";
import { Markdown } from "../../ui/Markdown.tsx";
import styles from "./ReviewBar.module.css";

// The agent's checklist, opened from the review bar, so the user can go through it themselves.
export function ThingsToCheck({ checklist }: { checklist: NonNullable<TaskRecord["checklist"]> }) {
  const writer = useApp((state) => nameOf(state.agents[checklist.agentId]));
  const count = checklist.items.length;
  return (
    <Popover.Root>
      <Popover.Trigger className={styles.fact}>
        <ListChecks size={14} aria-hidden />
        {count === 1 ? "1 thing to check" : `${count} things to check`}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className={styles.checks} side="top" align="start" sideOffset={10}>
          <strong>Things to check</strong>
          <p>{writer ?? "The agent"} wrote this list for the person who reviews the work.</p>
          <ol>
            {checklist.items.map((item) => (
              <li key={item.check}>
                <Markdown text={item.check} />
                <span className={styles.expected}>{item.expected}</span>
              </li>
            ))}
          </ol>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
