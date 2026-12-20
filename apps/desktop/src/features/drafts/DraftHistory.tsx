import { History, Undo2 } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { Button } from "../../ui/Button.tsx";
import { ago } from "../../ui/format.ts";
import menu from "../../ui/Menu.module.css";
import { Pill } from "../../ui/Pill.tsx";
import styles from "./DraftBox.module.css";

// One thing a request changed, worked out by the app from two versions; the model adds only why.
export interface DraftChange {
  kind: "added" | "changed" | "removed";
  text: string;
  reason?: string;
}

// A version of the draft; every request makes one, and so does going back to an older one.
export interface DraftVersion<T> {
  label: string;
  at: string;
  value: T;
  changes: DraftChange[];
}

const KIND: Record<DraftChange["kind"], { word: string; tone: "ok" | "accent" | "bad" }> = {
  added: { word: "Added", tone: "ok" },
  changed: { word: "Changed", tone: "accent" },
  removed: { word: "Removed", tone: "bad" },
};

const whenOf = (at: string) => {
  const text = ago(at);
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
};

const plural = (count: number) => (count === 1 ? "1 change" : `${count} changes`);

export function DraftHistory<T>({
  versions,
  at,
  onUndo,
  onRestore,
}: {
  versions: readonly DraftVersion<T>[];
  at: number;
  onUndo: () => void;
  onRestore: (index: number) => void;
}) {
  const current = versions[at];
  if (current === undefined) return null;
  const newest = at === versions.length - 1;
  const changes = newest ? current.changes : [];
  const title =
    changes.length > 0
      ? `${plural(changes.length)} from your request`
      : newest
        ? current.label
        : `Back to: ${current.label}`;
  return (
    <section className={styles.changes} aria-label="Changes">
      <header className={styles.changesHead}>
        <h3 className={styles.changesTitle}>{title}</h3>
        <div className={styles.changesActions}>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <Button variant="ghost">
                <History size={15} aria-hidden />
                History
              </Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                className={`${menu.surface} ${styles.history}`}
                align="end"
                sideOffset={6}
              >
                <DropdownMenu.Label className={styles.historyLabel}>History</DropdownMenu.Label>
                {versions
                  .map((version, index) => ({ version, index }))
                  .toReversed()
                  .map(({ version, index }) => (
                    <DropdownMenu.Item
                      key={`${version.at}-${index}`}
                      className={styles.version}
                      disabled={index === at}
                      onSelect={() => onRestore(index)}
                    >
                      <span className={styles.versionText}>
                        <strong>{version.label}</strong>
                        <span>{whenOf(version.at)}</span>
                      </span>
                      <span className={styles.versionEnd}>
                        {index === at ? "Current" : "Restore"}
                      </span>
                    </DropdownMenu.Item>
                  ))}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
          <Button onClick={onUndo} disabled={at === 0}>
            <Undo2 size={15} aria-hidden />
            Undo
          </Button>
        </div>
      </header>
      {changes.length === 0 ? null : (
        <ul className={styles.changeList}>
          {changes.map((change) => (
            <li key={`${change.kind}-${change.text}`} className={styles.change}>
              <span>
                <Pill tone={KIND[change.kind].tone}>{KIND[change.kind].word}</Pill>
              </span>
              <div>
                <p className={styles.changeText}>{change.text}</p>
                {change.reason === undefined ? null : (
                  <p className={styles.changeWhy}>{change.reason}</p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
