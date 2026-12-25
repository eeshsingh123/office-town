import type { Question, QuestionAnswer, UserRequestEvent } from "@office-town/contract";
import { type FormEvent, type ReactNode, useEffect, useRef } from "react";
import { api } from "../../api/client.ts";
import { clearDrafts, useDraft } from "../../store/drafts.ts";
import { Button } from "../../ui/Button.tsx";
import { useAnswer } from "./answer.ts";
import styles from "./RequestCard.module.css";

const OWN_ANSWER = "~own";

type QuestionEvent = Extract<UserRequestEvent, { type: "question.requested" }>;

function OptionText({ label, description }: { label: string; description?: string | undefined }) {
  return (
    <span className={styles.choiceText}>
      <span className={styles.choiceLabel}>{label}</span>
      {description === undefined ? null : (
        <span className={styles.choiceDescription}>{description}</span>
      )}
    </span>
  );
}

function OwnAnswer({
  question,
  value,
  onChange,
  onFocus,
}: {
  question: Question;
  value: string;
  onChange: (text: string) => void;
  onFocus?: () => void;
}) {
  return (
    <textarea
      className={styles.own}
      rows={1}
      aria-label={`Your own answer to: ${question.text}`}
      placeholder="Or type your own answer"
      value={value}
      onFocus={onFocus}
      onChange={(change) => onChange(change.target.value)}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || event.shiftKey) return;
        event.preventDefault();
        event.currentTarget.form?.requestSubmit();
      }}
    />
  );
}

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

// Number keys pick for the first such question on the page, while nothing else is being typed.
function useNumberKeys(count: number, onPick: (index: number) => void) {
  const list = useRef<HTMLDivElement>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || typing(event.target)) return;
      const index = Number(event.key) - 1;
      if (!Number.isInteger(index) || index < 0 || index >= count) return;
      if (document.querySelector("[data-number-keys]") !== list.current) return;
      if (document.querySelector("[role=dialog]") !== null) return;
      event.preventDefault();
      pick.current(index);
    };
    document.addEventListener("keydown", press);
    return () => document.removeEventListener("keydown", press);
  }, [count]);
  return list;
}

interface AnswerProps {
  question: Question;
  sending: boolean;
  own: string;
  onOwn: (text: string) => void;
  onAnswer: (selected: string[]) => void;
}

// One question with one answer: a click on it answers, with nothing more to press.
function OneAnswer({ question, sending, own, onOwn, onAnswer }: AnswerProps) {
  const list = useNumberKeys(question.options.length, (index) => {
    const option = question.options[index];
    if (option !== undefined && !sending) onAnswer([option.label]);
  });
  return (
    <>
      <div ref={list} data-number-keys className={styles.choices}>
        {question.options.map((option, index) => (
          <button
            key={option.label}
            type="button"
            className={styles.choice}
            disabled={sending}
            onClick={() => onAnswer([option.label])}
          >
            <kbd className={`${styles.number} centred`}>{index + 1}</kbd>
            <OptionText {...option} />
          </button>
        ))}
      </div>
      <div className={styles.ownLine}>
        <OwnAnswer question={question} value={own} onChange={onOwn} />
        <Button type="submit" disabled={sending || own.trim() === ""}>
          Send
        </Button>
      </div>
    </>
  );
}

function PickAnswers({
  question,
  name,
  picked,
  own,
  onPick,
  onOwn,
}: {
  question: Question;
  name: string;
  picked: string[];
  own: string;
  onPick: (picked: string[]) => void;
  onOwn: (text: string) => void;
}) {
  const type = question.multiSelect ? "checkbox" : "radio";
  const toggle = (value: string, checked: boolean) => {
    if (!question.multiSelect) onPick(checked ? [value] : []);
    else onPick(checked ? [...picked, value] : picked.filter((item) => item !== value));
  };
  return (
    <div className={styles.choices}>
      {question.options.map((option) => (
        <label key={option.label} className={styles.choice}>
          <input
            type={type}
            name={name}
            checked={picked.includes(option.label)}
            onChange={(change) => toggle(option.label, change.target.checked)}
          />
          <OptionText {...option} />
        </label>
      ))}
      <OwnAnswer
        question={question}
        value={own}
        onChange={(text) => {
          onOwn(text);
          if ((text.trim() !== "") !== picked.includes(OWN_ANSWER)) {
            toggle(OWN_ANSWER, text.trim() !== "");
          }
        }}
      />
    </div>
  );
}

export function QuestionBody({ event, context }: { event: QuestionEvent; context: ReactNode }) {
  const { sending, error, run } = useAnswer();
  const { requestId, questions } = event.payload;
  const draft = `request.${event.id}`;
  const [picked, setPicked] = useDraft<Record<string, string[]>>(`${draft}.picked`, {});
  const [own, setOwn] = useDraft<Record<string, string>>(`${draft}.own`, {});
  const only =
    questions.length === 1 && questions[0]?.multiSelect !== true ? questions[0] : undefined;
  // A pick of "your own answer" counts once its words are typed.
  const answers = questions.map((question) => ({
    questionId: question.questionId,
    selected: (question === only ? [OWN_ANSWER] : (picked[question.questionId] ?? [])).flatMap(
      (value) => (value === OWN_ANSWER ? own[question.questionId]?.trim() || [] : [value]),
    ),
  }));
  const complete = answers.every((answer) => answer.selected.length > 0);
  const send = (given: QuestionAnswer[]) =>
    void run(async () => {
      await api.command(event.sessionId, { type: "answerQuestion", requestId, answers: given });
      clearDrafts(draft);
    });
  const submit = (submitted: FormEvent) => {
    submitted.preventDefault();
    if (complete && !sending) send(answers);
  };
  return (
    <form className={styles.body} onSubmit={submit}>
      {context}
      {questions.map((question) => (
        <fieldset key={question.questionId} className={styles.fieldset}>
          <legend className={styles.legend}>{question.text}</legend>
          {question === only ? (
            <OneAnswer
              question={question}
              sending={sending}
              own={own[question.questionId] ?? ""}
              onOwn={(text) => setOwn({ ...own, [question.questionId]: text })}
              onAnswer={(selected) => send([{ questionId: question.questionId, selected }])}
            />
          ) : (
            <PickAnswers
              question={question}
              name={`${event.id}-${question.questionId}`}
              picked={picked[question.questionId] ?? []}
              own={own[question.questionId] ?? ""}
              onPick={(next) => setPicked({ ...picked, [question.questionId]: next })}
              onOwn={(text) => setOwn({ ...own, [question.questionId]: text })}
            />
          )}
        </fieldset>
      ))}
      {only !== undefined ? null : (
        <div className={styles.buttons}>
          <Button type="submit" variant="primary" disabled={!complete || sending}>
            Send answer
          </Button>
        </div>
      )}
      {error === undefined ? null : (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
