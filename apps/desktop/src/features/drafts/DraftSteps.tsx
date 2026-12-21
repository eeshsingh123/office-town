import type { DraftStep } from "@office-town/contract";
import { Check, ChevronDown, ChevronRight, LoaderCircle, Square } from "lucide-react";
import { useState } from "react";
import { Button } from "../../ui/Button.tsx";
import styles from "./DraftBox.module.css";
import { useDraftProgress } from "./progress.ts";

const STATE_WORDS: Record<DraftStep["state"], string> = {
  done: "Done",
  now: "In progress",
  todo: "Not started",
};

// Where the draft is, in a few steps; the model's thinking only when asked for (D-156).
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
  const [thinking, setThinking] = useState(false);
  const steps = progress?.steps ?? [];
  const thought = progress?.thinking.trim() ?? "";
  return (
    <section className={styles.progress} aria-label={title}>
      <div className={styles.progressHead}>
        <span className={styles.progressTitle} role="status" aria-live="polite">
          <LoaderCircle size={18} className={`spin ${styles.spinner}`} aria-hidden />
          {title}
        </span>
        <Button onClick={onStop}>
          <Square size={11} fill="currentColor" aria-hidden />
          Stop
        </Button>
      </div>
      {steps.length === 0 ? null : (
        <ol className={styles.steps}>
          {steps.map((step) => (
            <li key={step.title} className={styles.step} data-state={step.state}>
              <span className={styles.stepIcon}>
                {step.state === "done" ? <Check size={12} strokeWidth={3} aria-hidden /> : null}
                {step.state === "now" ? (
                  <LoaderCircle size={16} className="spin" aria-hidden />
                ) : null}
                <span className="visually-hidden">{STATE_WORDS[step.state]}: </span>
              </span>
              <div className={styles.stepText}>
                <span className={styles.stepTitle}>{step.title}</span>
                {step.detail === undefined ? null : (
                  <span className={styles.stepDetail}>{step.detail}</span>
                )}
                {step.state !== "now" || thought === "" ? null : (
                  <>
                    <button
                      type="button"
                      className={styles.toggle}
                      aria-expanded={thinking}
                      onClick={() => setThinking(!thinking)}
                    >
                      {thinking ? (
                        <ChevronDown size={15} aria-hidden />
                      ) : (
                        <ChevronRight size={15} aria-hidden />
                      )}
                      {thinking ? "Hide thinking" : "Show thinking"}
                    </button>
                    {thinking ? <p className={styles.thinking}>{thought}</p> : null}
                  </>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
