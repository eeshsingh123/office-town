import type { DraftQuestion, ImproveKind } from "@office-town/contract";
import { Sparkles, Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../../api/client.ts";
import { Button } from "../../ui/Button.tsx";
import form from "../../ui/Form.module.css";
import { Markdown } from "../../ui/Markdown.tsx";
import { pointsOf } from "../../ui/points.ts";
import draftStyles from "./DraftBox.module.css";
import { DraftQuestions, firstAnswers } from "./DraftQuestions.tsx";
import { DraftSteps } from "./DraftSteps.tsx";
import styles from "./Improve.module.css";
import { forgetProgress } from "./progress.ts";
import { useDrafter } from "./use-drafter.ts";

// Shorter text has too little to improve.
const MIN_LENGTH = 10;

interface Suggestion {
  // The text it was written from; dropped if the field changed meanwhile.
  from: string;
  text: string;
  questions: DraftQuestion[];
}

interface ImproveProps {
  kind: ImproveKind;
  value: string;
  onChange: (value: string) => void;
  // What the field belongs to, such as "Instructions for a Researcher in Marketing".
  context?: string | undefined;
}

// Rewrites a field's text with the drafter's model, as a suggestion: the field changes only on
// Use it, which can be undone once (D-162).
export function Improve({ kind, value, onChange, context }: ImproveProps) {
  const [drafter] = useDrafter();
  const [draftId, setDraftId] = useState<string>();
  const [suggestion, setSuggestion] = useState<Suggestion>();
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
        setSuggestion({ from, ...reply });
        setAnswers(firstAnswers(reply.questions));
      }
    } catch (failure) {
      if (!stopped.current) setError(failure instanceof Error ? failure.message : String(failure));
    }
    forgetProgress(id);
    setDraftId(undefined);
  };

  const stop = () => {
    if (draftId === undefined) return;
    stopped.current = true;
    void api.stopDraft(draftId);
  };

  const use = (text: string) => {
    setUndo(value);
    used.current = text;
    onChange(text);
    setSuggestion(undefined);
  };

  const busy = draftId !== undefined;
  const same = suggestion !== undefined && suggestion.text.trim() === suggestion.from.trim();
  return (
    <div className={styles.improve}>
      <div className={styles.bar}>
        <Button
          variant="ghost"
          disabled={busy || value.trim().length < MIN_LENGTH}
          onClick={() => void run()}
        >
          <Sparkles size={14} aria-hidden />
          Improve
        </Button>
        {undo === undefined ? null : (
          <Button
            variant="ghost"
            onClick={() => {
              used.current = undefined;
              onChange(undo);
              setUndo(undefined);
            }}
          >
            <Undo2 size={14} aria-hidden />
            Undo
          </Button>
        )}
      </div>

      {draftId === undefined ? null : (
        <DraftSteps draftId={draftId} title="Improving your text" onStop={stop} />
      )}
      {error === undefined ? null : (
        <p className={form.hint} role="alert">
          <span className={draftStyles.error}>{error}</span>
        </p>
      )}
      {dropped ? (
        <p className={form.hint}>Your text changed while it ran, so the suggestion was dropped.</p>
      ) : null}

      {suggestion === undefined || busy ? null : (
        <section className={styles.suggestion} aria-label="Suggested text">
          {same ? (
            <p className={form.hint}>Your text is already clear.</p>
          ) : kind === "rules" ? (
            <ul className={styles.rules}>
              {pointsOf(suggestion.text).map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          ) : (
            <Markdown text={suggestion.text} />
          )}
          <div className={styles.actions}>
            {same ? null : (
              <Button variant="primary" onClick={() => use(suggestion.text)}>
                Use it
              </Button>
            )}
            <Button variant="ghost" onClick={() => setSuggestion(undefined)}>
              {same ? "Close" : "Keep mine"}
            </Button>
          </div>
        </section>
      )}
      {suggestion === undefined || busy || suggestion.questions.length === 0 ? null : (
        <DraftQuestions
          label="Questions about your text"
          questions={suggestion.questions}
          answers={answers}
          onAnswers={setAnswers}
          onContinue={(answered) => void run(answered)}
        />
      )}
    </div>
  );
}
