import type { DraftQuestion } from "@office-town/contract";
import { useId } from "react";
import { Button } from "../../ui/Button.tsx";
import form from "../../ui/Form.module.css";
import styles from "./DraftBox.module.css";

// The first option of each question, picked until the user picks another.
export const firstAnswers = (questions: readonly DraftQuestion[]): Record<number, string> =>
  Object.fromEntries(
    questions.flatMap((question, number) =>
      question.options[0] === undefined ? [] : [[number, question.options[0]]],
    ),
  );

// "Q: … A: …" for each answered question, as the model reads answers.
export const answeredOf = (
  questions: readonly DraftQuestion[],
  answers: Record<number, string>,
): string[] =>
  questions.flatMap((question, index) => {
    const answer = answers[index]?.trim();
    return answer ? [`Q: ${question.question} A: ${answer}`] : [];
  });

// What the drafter asks when the answer would change what it writes; shared by drafts and Improve.
export function DraftQuestions({
  questions,
  answers,
  onAnswers,
  onContinue,
  label = "Questions about your draft",
  continueLabel = "Continue",
}: {
  questions: readonly DraftQuestion[];
  answers: Record<number, string>;
  onAnswers: (answers: Record<number, string>) => void;
  onContinue: (answered: string[]) => void;
  label?: string;
  continueLabel?: string;
}) {
  const id = useId();
  const answered = answeredOf(questions, answers);
  return (
    <section className={styles.questions} aria-label={label}>
      {questions.map((question, index) => {
        const own = question.options.includes(answers[index] ?? "") ? "" : (answers[index] ?? "");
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
                  onClick={() => onAnswers({ ...answers, [index]: option })}
                >
                  {option}
                </button>
              ))}
            </div>
            <div className={form.field}>
              <label className={form.hint} htmlFor={`${id}-own-${index}`}>
                Or write your own answer
              </label>
              <input
                id={`${id}-own-${index}`}
                className={form.input}
                value={own}
                onChange={(change) => onAnswers({ ...answers, [index]: change.target.value })}
              />
            </div>
          </div>
        );
      })}
      <div className={styles.questionActions}>
        <Button
          variant="primary"
          disabled={answered.length === 0}
          onClick={() => onContinue(answered)}
        >
          {continueLabel}
        </Button>
      </div>
    </section>
  );
}
