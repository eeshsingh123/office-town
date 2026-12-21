import type { DepartmentRecord } from "@office-town/contract";
import { useState } from "react";
import { api } from "../../api/client.ts";
import { navigate } from "../../store/app-store.ts";
import { clearDrafts } from "../../store/drafts.ts";
import { ConfirmDialog } from "../../ui/ConfirmDialog.tsx";
import form from "../../ui/Form.module.css";
import styles from "./DepartmentSettings.module.css";

// The one way to remove a department, from its settings or its menu (D-159).
export function RemoveDepartmentDialog({
  department,
  open,
  onOpenChange,
}: {
  department: DepartmentRecord;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [withHistory, setWithHistory] = useState(false);
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Remove ${department.name}?`}
      description="It leaves the Office and the chief stops giving it work. Files and apps shared with it stay. This cannot be undone."
      confirmLabel="Remove"
      danger
      onConfirm={async () => {
        await api.removeDepartment(department.id, withHistory);
        // Unsaved edits of a department that is gone would never be read again.
        clearDrafts(`department.${department.id}`);
        navigate({ name: "team" });
      }}
    >
      <fieldset className={styles.fieldset}>
        <legend className="visually-hidden">Its agents and task history</legend>
        <label className={form.choice}>
          <input
            type="radio"
            name="history"
            checked={!withHistory}
            onChange={() => setWithHistory(false)}
          />
          <span className={form.choiceText}>
            <strong>Keep its agents and task history</strong>
            <span className={form.hint}>
              Its tasks stay in Tasks; its agents become assistants.
            </span>
          </span>
        </label>
        <label className={form.choice}>
          <input
            type="radio"
            name="history"
            checked={withHistory}
            onChange={() => setWithHistory(true)}
          />
          <span className={form.choiceText}>
            <strong>Delete its agents and task history</strong>
            <span className={form.hint}>
              Its tasks, their results and its agents are deleted. Files the agents made stay in the
              workspace.
            </span>
          </span>
        </label>
      </fieldset>
    </ConfirmDialog>
  );
}
