import type { DraftQuestion, DraftReason, RoleSettings } from "@office-town/contract";
import { ArrowRight, ArrowUp, Plus, Sparkles } from "lucide-react";
import { type FormEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { create } from "zustand";
import { api } from "../../api/client.ts";
import { useDraft } from "../../store/drafts.ts";
import { Button } from "../../ui/Button.tsx";
import form from "../../ui/Form.module.css";
import composer from "../new-task/Composer.module.css";
import { ModelChip } from "../new-task/ModelChip.tsx";
import styles from "./DraftBox.module.css";
import { type DraftChange, DraftHistory, type DraftVersion } from "./DraftHistory.tsx";
import { DraftSteps } from "./DraftSteps.tsx";
import { forgetProgress } from "./progress.ts";
import { useDrafter } from "./use-drafter.ts";

export interface DraftRequest<T> {
  notes: string[];
  // How many of the notes the current version already holds (D-157).
  applied: number;
  drafter: RoleSettings;
  draftId: string;
  // The version before the current one, for "undo that" in words.
  previous: T | undefined;
}

export interface DraftResult<T> {
  questions: DraftQuestion[];
  suggestions: string[];
  // What the screen now shows, once there is a draft.
  value?: T | undefined;
  reasons?: DraftReason[] | undefined;
}

interface DraftBoxProps<T> {
  // Keeps what the box holds under this name.
  name: string;
  label: string;
  placeholder: string;
  action: string;
  // Once there is a draft, the box asks for changes to it.
  drafted: boolean;
  // Handed over from another screen and drafted at once.
  initial?: string;
  // What the box says once there is a draft.
  changePlaceholder?: string;
  // The button once a draft exists.
  updateLabel?: string;
  // Said while the draft is written.
  progressTitle?: string;
  run: (request: DraftRequest<T>) => Promise<DraftResult<T>>;
  // What the screen shows now, hand edits included; undefined before the first draft.
  current: T | undefined;
  // Puts an older version back on screen.
  restore: (value: T) => void;
  // What a request changed; the app works it out, the model only says why (D-158).
  compare?: (before: T, after: T, reasons: readonly DraftReason[]) => DraftChange[];
  // The version before any request, such as the department as saved.
  startLabel?: string;
  // A step the draft waits on, such as Continue once the outline is checked.
  next?: { label: string; note: string } | undefined;
}

type Asked = "describe" | "change" | "answers" | "next";

// By box name, the draft being written: it runs on while its screen is closed.
const useRunning = create<Record<string, string | undefined>>(() => ({}));

const keptVersions = (saved: unknown) => (Array.isArray(saved) ? saved : undefined);

const LABEL_LENGTH = 80;
const labelOf = (note: string) =>
  note.length > LABEL_LENGTH ? `${note.slice(0, LABEL_LENGTH - 1).trimEnd()}…` : note;

// Describe it in your own words; the model may ask what would change the draft. Every request
// makes a version the user can go back to until the draft is created or saved (D-158).
export function DraftBox<T>({
  name,
  label,
  placeholder,
  action,
  drafted,
  initial,
  changePlaceholder = "Change something, for example: make the reviewer use a free model",
  updateLabel = "Update draft",
  progressTitle = "Drafting",
  run,
  current,
  restore,
  compare,
  startLabel = "Before your changes",
  next,
}: DraftBoxProps<T>) {
  const [drafter, setDrafter] = useDrafter();
  const [notes, setNotes] = useDraft<string[]>(`${name}.notes`, []);
  const [applied, setApplied] = useDraft(`${name}.applied`, 0);
  const [text, setText] = useDraft(`${name}.text`, initial ?? "");
  const draftId = useRunning((running) => running[name]);
  const busy = draftId !== undefined;
  const [error, setError] = useState<string>();
  const [questions, setQuestions] = useDraft<DraftQuestion[]>(`${name}.questions`, []);
  const [answers, setAnswers] = useDraft<Record<number, string>>(`${name}.answers`, {});
  const [suggestions, setSuggestions] = useDraft<string[]>(`${name}.suggestions`, []);
  const [versions, setVersions] = useDraft<DraftVersion<T>[]>(`${name}.versions`, [], keptVersions);
  const [at, setAt] = useDraft(`${name}.at`, -1);
  const [handed, setHanded] = useDraft(`${name}.handed`, "");
  const started = useRef(false);
  const stopped = useRef(false);
  const textId = useId();

  // Hand edits made since the last request belong to the version on screen.
  const withEdits = (): { list: DraftVersion<T>[]; index: number } => {
    if (current === undefined) return { list: versions, index: at };
    if (versions.length === 0 || at < 0) {
      const start = {
        label: startLabel,
        at: new Date().toISOString(),
        value: current,
        changes: [],
      };
      return { list: [start], index: 0 };
    }
    return {
      list: versions.map((one, index) => (index === at ? { ...one, value: current } : one)),
      index: at,
    };
  };

  const send = async (added: string[], asked: Asked) => {
    const fresh = added.map((note) => note.trim()).filter(Boolean);
    if (fresh.length === 0 || busy) return;
    const all = [...notes, ...fresh];
    const id = crypto.randomUUID();
    useRunning.setState({ [name]: id });
    stopped.current = false;
    setError(undefined);
    const before = current;
    const { list, index } = withEdits();
    try {
      const answer = await run({
        notes: all,
        applied,
        drafter,
        draftId: id,
        previous: index > 0 ? list[index - 1]?.value : undefined,
      });
      setNotes(all);
      setText("");
      setQuestions(answer.questions);
      setAnswers(
        Object.fromEntries(
          answer.questions.flatMap((question, number) =>
            question.options[0] === undefined ? [] : [[number, question.options[0]]],
          ),
        ),
      );
      setSuggestions(answer.suggestions);
      if (answer.value !== undefined) {
        const changes =
          before === undefined || compare === undefined
            ? []
            : compare(before, answer.value, answer.reasons ?? []);
        const version: DraftVersion<T> = {
          label:
            before === undefined && asked !== "answers"
              ? "First draft"
              : asked === "answers"
                ? "Your answers to the questions"
                : labelOf(fresh[0] ?? ""),
          at: new Date().toISOString(),
          value: answer.value,
          changes,
        };
        setVersions([...list, version]);
        setAt(list.length);
        setApplied(all.length);
      }
    } catch (failure) {
      if (!stopped.current) setError(failure instanceof Error ? failure.message : String(failure));
    }
    forgetProgress(id);
    useRunning.setState({ [name]: undefined });
  };

  const stop = () => {
    if (draftId === undefined) return;
    stopped.current = true;
    void api.stopDraft(draftId);
  };

  const undo = () => {
    const { list, index } = withEdits();
    const back = list[index - 1];
    if (back === undefined) return;
    setVersions(list);
    setAt(index - 1);
    // Suggestions were written for the version left behind.
    setSuggestions([]);
    restore(back.value);
  };

  // Going back to an older version makes a new one, so nothing in the list is ever lost.
  const restoreVersion = (to: number) => {
    const { list } = withEdits();
    const picked = list[to];
    if (picked === undefined) return;
    const copy = {
      label: `Restored: ${picked.label}`,
      at: new Date().toISOString(),
      value: picked.value,
      changes: [],
    };
    setVersions([...list, copy]);
    setAt(list.length);
    setSuggestions([]);
    restore(picked.value);
  };

  // Once for each text: going back to this screen must not spend a run on it again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: drafts the handed-over text once
  useEffect(() => {
    if (started.current || initial === undefined || initial.trim() === "") return;
    started.current = true;
    if (initial === handed) return;
    setHanded(initial);
    void send([initial], "describe");
  }, []);

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    // The box can sit inside a page's own form, which must not save on a request.
    event?.stopPropagation();
    void send([text], drafted ? "change" : "describe");
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  };
  const answered = questions.flatMap((question, index) => {
    const answer = answers[index]?.trim();
    return answer ? [`Q: ${question.question} A: ${answer}`] : [];
  });

  return (
    <div className={styles.box} data-tour="draft">
      <form className={composer.composer} onSubmit={submit}>
        <label className="visually-hidden" htmlFor={textId}>
          {label}
        </label>
        <textarea
          id={textId}
          className={`${composer.prompt} ${styles.text}`}
          value={text}
          rows={drafted ? 1 : 3}
          placeholder={drafted ? changePlaceholder : placeholder}
          disabled={busy}
          onChange={(change) => setText(change.target.value)}
          onKeyDown={onKeyDown}
        />
        <div className={composer.bar}>
          <div className={composer.chips} title="The model that writes the draft">
            <ModelChip value={drafter} recent={[]} onChange={setDrafter} />
          </div>
          <Button type="submit" variant="primary" disabled={busy || text.trim() === ""}>
            {drafted ? <ArrowUp size={15} aria-hidden /> : <Sparkles size={15} aria-hidden />}
            {drafted ? updateLabel : action}
          </Button>
        </div>
      </form>

      {draftId === undefined ? null : (
        <DraftSteps draftId={draftId} title={progressTitle} onStop={stop} />
      )}

      {error === undefined ? null : (
        <p className={form.hint} role="alert">
          <span className={styles.error}>{error}</span>
        </p>
      )}

      {busy || versions.length < 2 ? null : (
        <DraftHistory versions={versions} at={at} onUndo={undo} onRestore={restoreVersion} />
      )}

      {questions.length === 0 || busy ? null : (
        <section className={styles.questions} aria-label="Questions about your draft">
          {questions.map((question, index) => {
            const own = question.options.includes(answers[index] ?? "")
              ? ""
              : (answers[index] ?? "");
            return (
              <div key={question.question} className={styles.question}>
                <strong className={styles.questionText}>{question.question}</strong>
                <div className={styles.options}>
                  {question.options.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={styles.option}
                      aria-pressed={answers[index] === option}
                      onClick={() => setAnswers({ ...answers, [index]: option })}
                    >
                      {option}
                    </button>
                  ))}
                </div>
                <div className={form.field}>
                  <label className={form.hint} htmlFor={`${textId}-own-${index}`}>
                    Or write your own answer
                  </label>
                  <input
                    id={`${textId}-own-${index}`}
                    className={form.input}
                    value={own}
                    onChange={(change) => setAnswers({ ...answers, [index]: change.target.value })}
                  />
                </div>
              </div>
            );
          })}
          <div className={styles.questionActions}>
            <Button
              variant="primary"
              disabled={answered.length === 0}
              onClick={() => void send(answered, "answers")}
            >
              Continue
            </Button>
          </div>
        </section>
      )}

      {suggestions.length === 0 || busy || questions.length > 0 ? null : (
        <div className={styles.suggestions}>
          <span className={form.hint}>You may have missed:</span>
          {suggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              className={styles.suggestion}
              onClick={() => void send([suggestion], "change")}
            >
              <Plus size={13} aria-hidden />
              {suggestion}
            </button>
          ))}
        </div>
      )}

      {next === undefined || busy || questions.length > 0 ? null : (
        <div className={styles.next}>
          <Button variant="primary" onClick={() => void send([next.note], "next")}>
            {next.label}
            <ArrowRight size={15} aria-hidden />
          </Button>
        </div>
      )}
    </div>
  );
}

export type { DraftChange };
