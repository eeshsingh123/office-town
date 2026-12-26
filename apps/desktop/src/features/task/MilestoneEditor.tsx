import type { MilestoneEdit, MilestoneRecord } from "@office-town/contract";
import { Plus } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "../../ui/Button.tsx";
import { PointsField } from "../../ui/PointsField.tsx";
import { pointsOf } from "../../ui/points.ts";
import { SwitchRow } from "../../ui/Switch.tsx";
import { showToast } from "../../ui/Toast.tsx";
import styles from "./Progress.module.css";

export function MilestoneEditor({
  milestone,
  onSave,
  onClose,
}: {
  // Left out for a new one, whose checks the agent works out.
  milestone?: MilestoneRecord;
  onSave: (edit: MilestoneEdit & { outcome: string }) => Promise<unknown>;
  onClose: () => void;
}) {
  const [outcome, setOutcome] = useState(milestone?.outcome ?? "");
  const [checks, setChecks] = useState(
    () => milestone?.checks.map((check) => check.text).join("\n") ?? "",
  );
  const [waitForUser, setWaitForUser] = useState(milestone?.waitForUser === true);
  const [saving, setSaving] = useState(false);
  const empty = outcome.trim() === "";
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (empty || saving) return;
    setSaving(true);
    const rest = milestone === undefined ? {} : { checks: pointsOf(checks), waitForUser };
    onSave({ outcome: outcome.trim(), ...rest })
      .then(onClose)
      .catch(() => {
        setSaving(false);
        showToast("The milestone could not be saved.");
      });
  };
  return (
    <form className={styles.editor} onSubmit={submit}>
      <textarea
        className={styles.input}
        rows={1}
        value={outcome}
        aria-label="Milestone"
        placeholder="What should work once this is reached?"
        // biome-ignore lint/a11y/noAutofocus: opened to type in
        autoFocus
        onChange={(change) => setOutcome(change.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
          if (event.key === "Escape") onClose();
        }}
      />
      {milestone === undefined ? null : (
        <>
          <PointsField
            label="Checks"
            value={checks}
            placeholder="What to try, and what should happen"
            addLabel="Add a check"
            onChange={setChecks}
          />
          <SwitchRow label="Ask me before going on" on={waitForUser} onChange={setWaitForUser} />
        </>
      )}
      <div className={styles.editorFoot}>
        <Button variant="ghost" className={styles.small} onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" className={styles.small} disabled={empty || saving}>
          {milestone === undefined ? "Add" : "Save"}
        </Button>
      </div>
    </form>
  );
}

export function AddMilestone({ onAdd }: { onAdd: (outcome: string) => Promise<unknown> }) {
  const [adding, setAdding] = useState(false);
  if (adding) {
    return (
      <MilestoneEditor onSave={({ outcome }) => onAdd(outcome)} onClose={() => setAdding(false)} />
    );
  }
  return (
    <button type="button" className={styles.add} onClick={() => setAdding(true)}>
      <Plus size={15} aria-hidden />
      Add a milestone
    </button>
  );
}
