import type { AutomationRecord, RoleSettings } from "@office-town/contract";
import { CalendarClock } from "lucide-react";
import { useState } from "react";
import { api } from "../../api/client.ts";
import { keepAutomation, useAutomations } from "../../store/automations.ts";
import { Button } from "../../ui/Button.tsx";
import menu from "../../ui/Menu.module.css";
import { showToast } from "../../ui/Toast.tsx";
import { ModelChip } from "../new-task/ModelChip.tsx";
import styles from "../usage/Usage.module.css";

function GoneModelRun({ automation }: { automation: AutomationRecord }) {
  const gone = automation.paused?.model;
  const [pick, setPick] = useState<RoleSettings>({
    harness: gone?.harness ?? "",
    environment: gone?.environment ?? { kind: "native" },
  });
  const [busy, setBusy] = useState(false);
  if (gone === undefined || automation.paused === undefined) return null;
  const save = async (runNow: boolean) => {
    setBusy(true);
    try {
      const { harness, model, effort } = pick;
      const saved = await api.pickAutomationModel(automation.id, {
        harness,
        ...(model === undefined ? {} : { model }),
        ...(effort === undefined ? {} : { effort }),
        runNow,
      });
      keepAutomation(saved);
      showToast(
        runNow ? `${automation.name} runs now.` : `${automation.name} runs at its next time.`,
      );
    } catch (failure) {
      showToast(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className={styles.stop}>
      <CalendarClock size={22} aria-hidden="true" />
      <div className={styles.stopText}>
        <strong>
          {automation.name} can't run: {automation.paused.reason.replace(/\.$/, "")}
        </strong>
        <span>Pick another model for it.</span>
      </div>
      <div className={styles.stopActions}>
        <ModelChip value={pick} recent={[]} onChange={setPick} triggerClassName={menu.chip} />
        <Button variant="primary" disabled={busy} onClick={() => void save(true)}>
          Save and run now
        </Button>
        <Button disabled={busy} onClick={() => void save(false)}>
          Save and skip this run
        </Button>
      </div>
    </li>
  );
}

// Automations held back by a model their AI app no longer offers. Each waits in Needs you and
// counts there like a request (D-155).
export function useGoneModelRuns(): AutomationRecord[] {
  const automations = useAutomations();
  return (automations ?? []).filter((one) => one.paused?.fix === "model");
}

export function GoneModelRuns() {
  const waiting = useGoneModelRuns();
  if (waiting.length === 0) return null;
  return (
    <section className={styles.stops} aria-label="Automations that need another model">
      <h2 className={styles.toolName}>Automations that need another model</h2>
      <ul className={styles.stopList}>
        {waiting.map((automation) => (
          <GoneModelRun key={automation.id} automation={automation} />
        ))}
      </ul>
    </section>
  );
}
