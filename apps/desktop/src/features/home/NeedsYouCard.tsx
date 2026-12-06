import { navigate } from "../../store/app-store.ts";
import { Button } from "../../ui/Button.tsx";
import card from "../../ui/Card.module.css";
import { Card } from "../../ui/Card.tsx";
import queue from "../needs-you/NeedsYouView.module.css";
import { showAsk } from "../needs-you/NeedsYouView.tsx";
import { type Ask, KIND_LABEL, waitedFor } from "../needs-you/queue.ts";
import styles from "./Home.module.css";

const SHOWN = 4;

function AskRow({ ask, now }: { ask: Ask; now: number }) {
  return (
    <li className={card.row}>
      <span className={queue.kind} data-kind={ask.kind}>
        {KIND_LABEL[ask.kind]}
      </span>
      <span className={card.rowText}>
        <span className={card.rowName} title={ask.title}>
          {ask.title}
        </span>
        <span className={card.rowLine}>
          {ask.agentName} · {ask.taskName} · {waitedFor(ask.askedAt, now)}
        </span>
      </span>
      <Button className={styles.rowAction} onClick={() => showAsk(ask.key)}>
        {ask.kind === "question" ? "Answer" : "Review"}
      </Button>
    </li>
  );
}

// Home: what waits on the user, most urgent first; only while something waits.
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
          <AskRow key={ask.key} ask={ask} now={now} />
        ))}
      </ul>
    </Card>
  );
}
