import type { DraftStep } from "@office-town/contract";
import { Check, ChevronDown, ChevronRight, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../ui/Button.tsx";
import styles from "./DraftSteps.module.css";
import { useDraftProgress } from "./progress.ts";

const STATE_WORDS: Record<DraftStep["state"], string> = {
  done: "Done",
  now: "In progress",
  todo: "Not started",
};

// Seconds since it mounted, ticking once a second.
function useSeconds(): number {
  const [started] = useState(() => Date.now());
  const [now, setNow] = useState(started);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return Math.floor((now - started) / 1000);
}

// The steps, done in past tense, the current one shimmering, the rest still to do (D-165).
export function StepList({ steps, live }: { steps: readonly DraftStep[]; live: boolean }) {
  return (
    <ol className={styles.steps}>
      {steps.map((step) => (
        <li key={step.title} className={styles.step} data-state={step.state}>
          <span className={styles.icon}>
            {step.state === "done" ? <Check size={14} strokeWidth={2.5} aria-hidden /> : null}
            {step.state === "now" && live ? (
              <LoaderCircle size={14} className="spin" aria-hidden />
            ) : null}
            <span className="visually-hidden">{STATE_WORDS[step.state]}: </span>
          </span>
          <span>
            <span className={step.state === "now" && live ? styles.shimmer : undefined}>
              {step.title}
            </span>
            {step.detail === undefined ? null : (
              <span className={styles.detail}>{step.detail}</span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

// The model's thinking, folded until asked for; open, it follows the newest words.
export function Thinking({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const element = box.current;
    if (open && element !== null) element.scrollTop = element.scrollHeight;
  });
  if (text === "") return null;
  return (
    <>
      <button
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
        {open ? "Hide thinking" : "Show thinking"}
      </button>
      {open ? (
        <pre ref={box} className={styles.thinking}>
          {text}
        </pre>
      ) : null}
    </>
  );
}

// Where a draft is while it is written: one line with the time so far and Stop, then its steps.
export function DraftSteps({
  draftId,
  title,
  onStop,
}: {
  draftId: string;
  title: string;
  onStop: () => void;
}) {
  const progress = useDraftProgress(draftId);
  const seconds = useSeconds();
  const steps = progress?.steps ?? [];
  return (
    <section className={styles.progress} aria-label={title}>
      <div className={styles.head}>
        <span className={styles.title} role="status">
          <LoaderCircle size={16} className={`spin ${styles.spinner}`} aria-hidden />
          {title}
          <span className={styles.time} aria-hidden>
            {seconds}s
          </span>
        </span>
        <Button variant="ghost" onClick={onStop}>
          Stop
        </Button>
      </div>
      {steps.length === 0 ? null : <StepList steps={steps} live />}
      <Thinking text={progress?.thinking.trim() ?? ""} />
    </section>
  );
}
