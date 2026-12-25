import { navigate } from "../../store/app-store.ts";
import card from "../../ui/Card.module.css";
import { Card } from "../../ui/Card.tsx";
import { AskActions, AskWords } from "../needs-you/AskLine.tsx";
import { showAsk } from "../needs-you/NeedsYouView.tsx";
import type { Ask } from "../needs-you/queue.ts";

const SHOWN = 4;

export function NeedsYouCard({ asks, now }: { asks: readonly Ask[]; now: number }) {
  if (asks.length === 0) return null;
  return (
    <Card
      id="home-needs-title"
      title="Needs you"
      link={{
        label: asks.length > SHOWN ? `All ${asks.length} in Needs you` : "Open Needs you",
        open: () => navigate({ name: "needs-you" }),
      }}
    >
      <ul className={card.rows}>
        {asks.slice(0, SHOWN).map((ask) => (
          <li key={ask.key} className={card.row}>
            <AskWords ask={ask} now={now} />
            <AskActions ask={ask} onOpen={() => showAsk(ask.key)} />
          </li>
        ))}
      </ul>
    </Card>
  );
}
