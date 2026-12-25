import { Gauge, Info, LayoutGrid, PanelRightClose, PanelRightOpen, Plus } from "lucide-react";
import { Tooltip } from "radix-ui";
import { navigate, useApp } from "../../store/app-store.ts";
import { arrangeRooms } from "../../store/live.ts";
import { Button } from "../../ui/Button.tsx";
import { showToast } from "../../ui/Toast.tsx";
import { useNow } from "../../ui/use-now.ts";
import { useAccountLabels } from "../usage/identity.ts";
import { fullest, percent } from "../usage/limits.ts";
import { FindOnFloor } from "./FindOnFloor.tsx";
import { setPanelOpen, useOffice } from "./office-state.ts";
import styles from "./TopBar.module.css";
import { useCounts } from "./use-counts.ts";
import { goToNextWaiting } from "./waiting-keys.ts";

interface FullAccount {
  harness: string;
  account: string;
  used: number;
}

// Accounts used up right now; the bar names the program, Usage has the rest.
function useFullAccounts(): FullAccount[] {
  const harnesses = useApp((state) => state.harnesses);
  const accounts = useApp((state) => state.accounts);
  const limits = useApp((state) => state.limits);
  const labelOf = useAccountLabels();
  const now = useNow(60_000);
  return accounts
    .map((account) => ({ account, used: fullest(limits[account.id], now)?.usedFraction ?? 0 }))
    .filter(({ used }) => used >= 1)
    .map(({ account, used }) => ({
      harness:
        harnesses.find((known) => known.harness === account.harness)?.name ?? account.harness,
      account: labelOf(account),
      used,
    }));
}

function FloorTip() {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button
          type="button"
          className={styles.tipButton}
          aria-label="How to get around the Office"
        >
          <Info size={14} aria-hidden />
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className={styles.tip} align="start" sideOffset={6}>
          Walk with WASD or the arrow keys. Double-click someone to chat, drag to select several.
          Hold Space and drag to move around.
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

// Only what can be acted on: counts live on Home, usage on its own page.
export function TopBar() {
  const focus = useApp((state) => state.focus);
  const hasDepartments = useApp((state) => Object.keys(state.departments).length > 0);
  const moved = useApp((state) => Object.keys(state.roomPositions).length > 0);
  const panelOpen = useOffice((state) => state.panelOpen);
  // The panel toggle only once something is picked; nothing picked, the panel stays closed.
  const picked = useApp(
    (state) =>
      state.selection.length > 0 || (state.view.name === "office" && state.view.room !== undefined),
  );
  const { working, order } = useCounts();
  const full = useFullAccounts();
  const at = focus === undefined ? -1 : order.indexOf(focus.agentId);

  return (
    <header className={styles.bar}>
      <h1 className={styles.title}>Office</h1>
      <FloorTip />
      {working === 0 ? null : <span className={styles.count}>{working} working</span>}

      <div className={styles.end}>
        <FindOnFloor />
        {full.length === 0 ? null : (
          <button
            type="button"
            className={styles.limit}
            onClick={() => navigate({ name: "usage" })}
            title={`${full.map((one) => `${one.account} on ${one.harness}`).join(", ")}. Open Usage`}
          >
            <Gauge size={13} aria-hidden />
            {full.length === 1 && full[0] !== undefined
              ? `${full[0].harness} ${percent(Math.min(full[0].used, 1))} used`
              : `${full.length} accounts 100% used`}
          </button>
        )}
        {order.length === 0 ? null : (
          <button
            type="button"
            className={styles.needYou}
            onClick={goToNextWaiting}
            title="Go to the next waiting agent (N)"
          >
            <span className={styles.waitDot} aria-hidden />
            {at === -1 ? `${order.length} need you` : `${at + 1} of ${order.length}`}
          </button>
        )}
        {/* Only once a room was dragged; untouched rooms already sit in rows under the chief. */}
        {moved ? (
          <Button
            variant="ghost"
            onClick={() => {
              arrangeRooms().catch(() => showToast("Could not arrange the rooms. Try again."));
            }}
            title="Put every room you moved back in rows under the chief"
          >
            <LayoutGrid size={14} aria-hidden />
            Arrange rooms
          </Button>
        ) : null}
        {/* An empty office offers it in its sample room instead. */}
        {hasDepartments ? (
          <Button onClick={() => navigate({ name: "new-department" })}>
            <Plus size={14} aria-hidden />
            New department
          </Button>
        ) : null}
        {picked ? (
          <button
            type="button"
            className={styles.panelToggle}
            onClick={() => setPanelOpen(!panelOpen)}
            aria-label={panelOpen ? "Hide side panel" : "Show side panel"}
            title={panelOpen ? "Hide side panel" : "Show side panel"}
          >
            {panelOpen ? (
              <PanelRightClose size={16} aria-hidden />
            ) : (
              <PanelRightOpen size={16} aria-hidden />
            )}
          </button>
        ) : null}
      </div>
    </header>
  );
}
