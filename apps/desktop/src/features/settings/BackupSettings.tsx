import type { Backup, BackupList } from "@office-town/contract";
import { useEffect, useState } from "react";
import { api } from "../../api/client.ts";
import { Button } from "../../ui/Button.tsx";
import { ConfirmDialog } from "../../ui/ConfirmDialog.tsx";
import { byteSize, clockTime, dateText } from "../../ui/format.ts";
import { Notice } from "../../ui/Notice.tsx";
import { SettingRow } from "../../ui/Switch.tsx";
import { showToast } from "../../ui/Toast.tsx";

const madeAt = ({ createdAt }: Backup) =>
  `${dateText(new Date(createdAt), "dayMonth")}, ${clockTime(createdAt)}`;

function Problem({ problem }: { problem: NonNullable<BackupList["problem"]> }) {
  return problem.damaged ? (
    <Notice tone="bad" title="Your saved history is damaged">
      It can't be copied any more, and parts of it may not open. Restore the newest copy below.
    </Notice>
  ) : (
    <Notice title="The last copy could not be made">{problem.message}</Notice>
  );
}

export function BackupSettings() {
  const [list, setList] = useState<BackupList>();
  const [copying, setCopying] = useState(false);
  const [restoring, setRestoring] = useState<Backup>();
  const read = () =>
    api.listBackups().then(setList, (error: unknown) => {
      console.error("Could not list the copies.", error);
    });
  // biome-ignore lint/correctness/useExhaustiveDependencies: read once, when the page opens
  useEffect(() => void read(), []);
  const copyNow = async () => {
    setCopying(true);
    try {
      setList(await api.backUpNow());
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error));
      await read();
    }
    setCopying(false);
  };
  const backups = list?.backups ?? [];
  const bytes = backups.reduce((sum, backup) => sum + backup.bytes, 0);
  return (
    <>
      <SettingRow
        label="Daily copy"
        hint={`Tasks, chats, teams and settings are copied once a day while the app is open, and the last 3 copies are kept on this computer${bytes === 0 ? "" : ` (${byteSize(bytes)})`}. Attached files and files in your folders are not included.`}
      >
        <Button busy={copying} onClick={() => void copyNow()}>
          Back up now
        </Button>
      </SettingRow>
      {list?.problem === undefined ? null : (
        <div>
          <Problem problem={list.problem} />
        </div>
      )}
      {backups.map((backup) => (
        <SettingRow
          key={backup.name}
          label={madeAt(backup)}
          hint={`${byteSize(backup.bytes)}${backup.beforeUpdate ? ", made before an update" : ""}`}
        >
          <Button onClick={() => setRestoring(backup)}>Restore</Button>
        </SettingRow>
      ))}
      <ConfirmDialog
        open={restoring !== undefined}
        onOpenChange={(open) => {
          if (!open) setRestoring(undefined);
        }}
        title={restoring === undefined ? "" : `Go back to ${madeAt(restoring)}?`}
        description="Office Town restarts with your tasks, chats, teams and settings as they were then. How they are now is copied first, so you can come back to it. Automations continue from now and don't repeat what they missed."
        confirmLabel="Restore"
        onConfirm={() => api.restoreBackup(restoring?.name ?? "")}
      />
    </>
  );
}
