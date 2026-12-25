import { api } from "../../api/client.ts";
import { navigate } from "../../store/app-store.ts";
import { Button } from "../../ui/Button.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { useLoaded } from "../../ui/use-loaded.ts";
import { useNow } from "../../ui/use-now.ts";

const LOOK_EVERY_MS = 10 * 60_000;

// The daily copy finds damage while the app still works, so there is time to go back to a good one.
export function DamagedHistory() {
  const look = Math.floor(useNow() / LOOK_EVERY_MS);
  const problem = useLoaded(`backups-${look}`, api.listBackups).value?.problem;
  if (problem?.damaged !== true) return null;
  return (
    <Notice
      tone="bad"
      title="Your saved history is damaged"
      actions={
        <Button onClick={() => navigate({ name: "settings", section: "backups" })}>
          See copies
        </Button>
      }
    >
      Parts of it may not open. Restore the newest copy in Settings.
    </Notice>
  );
}
