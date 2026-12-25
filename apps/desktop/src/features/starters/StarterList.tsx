import { ArrowRight } from "lucide-react";
import { navigate, useApp } from "../../store/app-store.ts";
import { readDraft, writeDraft } from "../../store/drafts.ts";
import { forSession, useKept } from "../../store/kept.ts";
import card from "../../ui/Card.module.css";
import { TabRow } from "../../ui/TabRow.tsx";
import { showToast } from "../../ui/Toast.tsx";
import { STARTER_DRAFT, TARGET_DRAFT, TASK_DRAFT } from "../new-task/targets.ts";
import styles from "./StarterList.module.css";
import {
  isStarterText,
  PURPOSES,
  type Purpose,
  type Starter,
  startersFor,
  starterTarget,
  whoDoes,
} from "./starters.ts";

// One job a line: what it is, what comes out of it and who does it.
export function StarterRows(props: {
  starters: readonly Starter[];
  onPick: (starter: Starter) => void;
}) {
  return (
    <ul className={`${card.card} ${card.rows}`}>
      {props.starters.map((starter) => {
        const { icon: Icon } = starter;
        return (
          <li key={starter.id}>
            <button type="button" className={styles.row} onClick={() => props.onPick(starter)}>
              <Icon size={18} strokeWidth={1.75} className={styles.icon} aria-hidden />
              <span className={styles.text}>
                <span className={styles.title}>{starter.title}</span>
                <span className={styles.gives}>{starter.youGet}</span>
              </span>
              <span className={styles.who}>{whoDoes(starter)}</span>
              <ArrowRight size={16} className={styles.go} aria-hidden />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// Opens a job where it is finished: the New task box, or the steps of a new automation.
export function openStarter(starter: Starter): void {
  if (starter.job.kind === "automation") {
    navigate({ name: "new-automation", recipe: starter.job.recipe });
    return;
  }
  const written = readDraft(`${TASK_DRAFT}.prompt`);
  const own = typeof written === "string" && written.trim() !== "" && !isStarterText(written);
  writeDraft(`${TASK_DRAFT}.prompt`, starter.job.prompt);
  writeDraft(TARGET_DRAFT, starterTarget(starter));
  writeDraft(STARTER_DRAFT, starter.id);
  navigate({ name: "new-task", starter: starter.id });
  if (own) {
    showToast("Your text was replaced.", {
      label: "Bring it back",
      run: () => writeDraft(`${TASK_DRAFT}.prompt`, written),
    });
  }
}

const PICKED = forSession<Purpose | undefined>("starters.purpose", undefined);

export function StarterList({ onPick }: { onPick: (starter: Starter) => void }) {
  const purpose = useApp((state) => state.onboarding?.purpose);
  const [picked, setPicked] = useKept(PICKED);
  const shown = picked ?? purpose ?? "software";
  return (
    <section className={styles.list} aria-labelledby="starters-title">
      <h2 id="starters-title" className={styles.heading}>
        Or start with one of these
      </h2>
      <TabRow label="Kind of work" tabs={PURPOSES} value={shown} onChange={setPicked} />
      <StarterRows starters={startersFor(shown)} onPick={onPick} />
    </section>
  );
}
