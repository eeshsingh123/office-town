import type {
  DraftProgress,
  DraftQuestion,
  ImproveKind,
  RoleSettings,
} from "@office-town/contract";
import { ChevronDown, ChevronRight, Sparkles, Undo2, X } from "lucide-react";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api } from "../../api/client.ts";
import { Button } from "../../ui/Button.tsx";
import form from "../../ui/Form.module.css";
import { Markdown } from "../../ui/Markdown.tsx";
import { pointsOf } from "../../ui/points.ts";
import { ModelChip } from "../new-task/ModelChip.tsx";
import draftStyles from "./DraftBox.module.css";
import { DraftQuestions, firstAnswers } from "./DraftQuestions.tsx";
import { DraftSteps, StepList, Thinking } from "./DraftSteps.tsx";
import styles from "./Improve.module.css";
import { forgetProgress, progressOf } from "./progress.ts";
import { useDrafter } from "./use-drafter.ts";

// Shorter text has too little to improve.
const MIN_LENGTH = 10;

interface Suggestion {
  // The text it was written from; dropped if the field changed meanwhile.
  from: string;
  text: string;
  added: string[];
  seconds: number;
  // Its steps and thinking, to look back at.
  progress: DraftProgress | undefined;
}

interface ImproveOptions {
  kind: ImproveKind;
  value: string;
  onChange: (value: string) => void;
  // What the field belongs to, such as "Instructions for a Researcher in Marketing".
  context?: string | undefined;
}

export type Improving = ReturnType<typeof useImprove>;

// Rewrites a field's text with the drafting model, as a suggestion: the field changes only on
// Use it, which can be undone until the text changes again (D-162). The button sits in the
// field; progress, the suggestion and questions show under it (D-165).
export function useImprove({ kind, value, onChange, context }: ImproveOptions) {
  const [drafter, setDrafter] = useDrafter();
  const [draftId, setDraftId] = useState<string>();
  const [suggestion, setSuggestion] = useState<Suggestion>();
  const [questions, setQuestions] = useState<DraftQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [undo, setUndo] = useState<string>();
  const [error, setError] = useState<string>();
  const [dropped, setDropped] = useState(false);
  const latest = useRef(value);
  const used = useRef<string>(undefined);
  const stopped = useRef(false);
  latest.current = value;

  // Undo is offered only until the text changes again.
  useEffect(() => {
    if (used.current !== undefined && value !== used.current) {
      used.current = undefined;
      setUndo(undefined);
    }
  }, [value]);

  const run = async (answered?: string[]) => {
    const from = value;
    const id = crypto.randomUUID();
    const started = Date.now();
    stopped.current = false;
    setDraftId(id);
    setError(undefined);
    setDropped(false);
    setSuggestion(undefined);
    try {
      const reply = await api.improveText({
        text: from,
        kind,
        drafter,
        draftId: id,
        ...(context === undefined ? {} : { context }),
        ...(answered === undefined ? {} : { answers: answered }),
      });
      if (latest.current !== from) setDropped(true);
      else {
        setSuggestion({
          from,
          text: reply.text,
          added: reply.added,
          seconds: Math.max(1, Math.round((Date.now() - started) / 1000)),
          progress: progressOf(id),
        });
        setQuestions(reply.questions);
        setAnswers(firstAnswers(reply.questions));
      }
    } catch (failure) {
      if (!stopped.current) setError(failure instanceof Error ? failure.message : String(failure));
    }
    forgetProgress(id);
    setDraftId(undefined);
  };

  return {
    kind,
    value,
    drafter,
    setDrafter: (next: RoleSettings) => setDrafter(next),
    draftId,
    busy: draftId !== undefined,
    canRun: draftId === undefined && value.trim().length >= MIN_LENGTH,
    suggestion,
    questions,
    answers,
    setAnswers,
    undo,
    error,
    dropped,
    run: (answered?: string[]) => void run(answered),
    stop: () => {
      if (draftId === undefined) return;
      stopped.current = true;
      void api.stopDraft(draftId);
    },
    use: (text: string) => {
      setUndo(value);
      used.current = text;
      onChange(text);
      setSuggestion(undefined);
    },
    undoUse: () => {
      if (undo === undefined) return;
      used.current = undefined;
      onChange(undo);
      setUndo(undefined);
    },
    keep: () => setSuggestion(undefined),
    closeQuestions: () => setQuestions([]),
  };
}

// Improve and Undo, for a field's own bar; the model sits beside Improve unless the bar has it.
export function ImproveButton({
  improve,
  withModel = true,
}: {
  improve: Improving;
  withModel?: boolean;
}) {
  return (
    <div className={styles.buttons}>
      {improve.undo === undefined ? null : (
        <Button variant="ghost" className={styles.small} onClick={improve.undoUse}>
          <Undo2 size={14} aria-hidden />
          Undo
        </Button>
      )}
      <div className={withModel ? styles.split : undefined}>
        <Button
          variant="ghost"
          className={styles.small}
          disabled={!improve.canRun}
          busy={improve.busy}
          title="Rewrite this text so it is clearer and complete"
          onClick={() => improve.run()}
        >
          {improve.busy ? null : <Sparkles size={14} aria-hidden />}
          Improve
        </Button>
        {withModel ? (
          <ModelChip
            compact
            value={improve.drafter}
            recent={[]}
            showEffort={false}
            onChange={improve.setDrafter}
            triggerClassName={styles.model}
          />
        ) : null}
      </div>
    </div>
  );
}

// A field with Improve in its corner, for a text box that has no bar of its own.
export function ImproveField({ improve, children }: { improve: Improving; children: ReactNode }) {
  return (
    <div className={styles.field}>
      {children}
      <div className={styles.corner}>
        <ImproveButton improve={improve} />
      </div>
    </div>
  );
}

// Long text shows its start until opened.
function useOverflow(open: boolean) {
  const box = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  useLayoutEffect(() => {
    const element = box.current;
    if (element === null) return;
    const check = () => setOverflows(element.scrollHeight > element.clientHeight + 4);
    if (!open) check();
    const observer = new ResizeObserver(() => {
      if (!open) check();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [open]);
  return { box, overflows };
}

function SuggestionCard({ improve, suggestion }: { improve: Improving; suggestion: Suggestion }) {
  const [open, setOpen] = useState(false);
  const [steps, setSteps] = useState(false);
  const { box, overflows } = useOverflow(open);
  const same = suggestion.text.trim() === suggestion.from.trim();
  const progress = suggestion.progress;
  return (
    <section className={styles.suggestion} aria-label="Suggested text">
      <header className={styles.head}>
        <strong>{same ? "Your text is already clear" : "Suggestion"}</strong>
        <button
          type="button"
          className={styles.took}
          aria-expanded={steps}
          disabled={progress === undefined}
          onClick={() => setSteps(!steps)}
        >
          Improved in {suggestion.seconds}s
          {progress === undefined ? null : steps ? (
            <ChevronDown size={14} aria-hidden />
          ) : (
            <ChevronRight size={14} aria-hidden />
          )}
        </button>
      </header>
      {steps && progress !== undefined ? (
        <div className={styles.trace}>
          <StepList steps={progress.steps} live={false} />
          <Thinking text={progress.thinking.trim()} />
        </div>
      ) : null}
      {same ? null : (
        <>
          {suggestion.added.length === 0 ? null : (
            <p className={styles.added}>Added: {suggestion.added.join(", ")}.</p>
          )}
          <div ref={box} className={styles.body} data-open={open || undefined}>
            {improve.kind === "rules" ? (
              <ul className={styles.rules}>
                {pointsOf(suggestion.text).map((rule) => (
                  <li key={rule}>{rule}</li>
                ))}
              </ul>
            ) : (
              <Markdown text={suggestion.text} />
            )}
            {overflows && !open ? <span className={styles.fade} aria-hidden /> : null}
          </div>
        </>
      )}
      <footer className={styles.actions}>
        {same ? null : (
          <Button variant="primary" onClick={() => improve.use(suggestion.text)}>
            Use it
          </Button>
        )}
        <Button variant="ghost" onClick={improve.keep}>
          {same ? "Close" : "Keep mine"}
        </Button>
        {overflows || open ? (
          <button
            type="button"
            className={styles.more}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? "Show less" : "Show all"}
          </button>
        ) : null}
      </footer>
    </section>
  );
}

// Under the field: progress while it runs, then the suggestion, then any questions, which stay
// after Use it until answered or closed.
export function ImprovePanel({ improve }: { improve: Improving }) {
  const { suggestion, questions, busy } = improve;
  return (
    <>
      {improve.draftId === undefined ? null : (
        <DraftSteps draftId={improve.draftId} title="Improving your text" onStop={improve.stop} />
      )}
      {improve.error === undefined ? null : (
        <p className={form.hint} role="alert">
          <span className={draftStyles.error}>{improve.error}</span>
        </p>
      )}
      {improve.dropped ? (
        <p className={form.hint}>Your text changed while it ran, so the suggestion was dropped.</p>
      ) : null}
      {suggestion === undefined || busy ? null : (
        <SuggestionCard improve={improve} suggestion={suggestion} />
      )}
      {busy || questions.length === 0 ? null : (
        <div className={styles.questions}>
          <div className={styles.questionsHead}>
            <strong>Questions about your text</strong>
            <Button
              variant="ghost"
              icon
              aria-label="Close the questions"
              onClick={improve.closeQuestions}
            >
              <X size={15} aria-hidden />
            </Button>
          </div>
          <DraftQuestions
            label="Questions about your text"
            continueLabel="Improve with answers"
            questions={questions}
            answers={improve.answers}
            onAnswers={improve.setAnswers}
            onContinue={(answered) => improve.run(answered)}
          />
        </div>
      )}
    </>
  );
}
