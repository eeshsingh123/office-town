import type { AutomationRecord } from "@office-town/contract";
import { navigate } from "../../store/app-store.ts";
import { useAutomations } from "../../store/automations.ts";
import card from "../../ui/Card.module.css";
import { Card } from "../../ui/Card.tsx";
import { useWho, WhoAvatar } from "./parts.tsx";
import { runTime } from "./words.ts";

const SHOWN = 4;

function Row({ automation, at }: { automation: AutomationRecord; at: string }) {
  const who = useWho(automation.task);
  return (
    <li>
      <button
        type="button"
        className={card.row}
        onClick={() => navigate({ name: "automation", automationId: automation.id })}
      >
        <WhoAvatar task={automation.task} size={24} />
        <span className={card.rowText}>
          <span className={card.rowName}>{automation.name}</span>
          <span className={card.rowLine}>{who.name}</span>
        </span>
        <time dateTime={at} className={card.rowLine}>
          {runTime(at)}
        </time>
      </button>
    </li>
  );
}

// Home: the next planned runs, soonest first; only while some are planned.
export function UpcomingRunsCard() {
  const automations = useAutomations();
  const planned = (automations ?? [])
    .flatMap((automation) =>
      automation.nextRunAt === undefined ? [] : [{ automation, at: automation.nextRunAt }],
    )
    .toSorted((a, b) => a.at.localeCompare(b.at));
  if (planned.length === 0) return null;
  return (
    <Card
      id="upcoming-runs-title"
      title="Upcoming automation runs"
      link={{ label: "Automations", open: () => navigate({ name: "automations" }) }}
    >
      <ul className={card.rows}>
        {planned.slice(0, SHOWN).map(({ automation, at }) => (
          <Row key={automation.id} automation={automation} at={at} />
        ))}
      </ul>
    </Card>
  );
}
