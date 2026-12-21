import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { Markdown } from "../../ui/Markdown.tsx";
import styles from "./SentText.module.css";
import { TaggedText, useKnownTags } from "./Tags.tsx";

// The user's own words, shown the same on a task and in chat: formatting shows, line breaks stay,
// tags show in colour, and a long message folds so the work below stays in view.
export function SentText({ text }: { text: string }) {
  const tags = useKnownTags();
  const render = useCallback((words: string) => <TaggedText text={words} tags={tags} />, [tags]);
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  // Measured, not guessed from the text, so a narrow panel folds what a wide one shows whole.
  useLayoutEffect(() => {
    const element = box.current;
    if (element === null || open) return;
    const measure = () => setCut(element.scrollHeight > element.clientHeight + 2);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [open]);
  const folded = open ? "" : cut ? `${styles.folded} ${styles.faded}` : styles.folded;
  return (
    <>
      <div ref={box} className={`${styles.text} ${folded}`}>
        <Markdown text={text} renderText={render} />
      </div>
      {cut ? (
        <button
          type="button"
          className={styles.more}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? "Show less" : "Show more"}
        </button>
      ) : null}
    </>
  );
}
