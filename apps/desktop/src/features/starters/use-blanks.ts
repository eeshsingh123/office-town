import { type KeyboardEvent, type RefObject, useEffect } from "react";

interface BlanksOptions {
  text: string;
  blanks: readonly string[];
  field: RefObject<HTMLTextAreaElement | null>;
  // A new one for each starter put in the box, which moves the cursor to its first blank.
  filledBy: { starter?: string } | undefined;
}

// A starter's {blanks} in the box: one is picked whole, and Tab goes to the next.
export function useBlanks({ text, blanks, field, filledBy }: BlanksOptions) {
  const places = blanks
    .map((blank) => ({ from: text.indexOf(blank), to: text.indexOf(blank) + blank.length }))
    .toSorted((a, b) => a.from - b.from);
  const pick = (place: { from: number; to: number } | undefined) => {
    const box = field.current;
    if (box === null || place === undefined) return;
    box.focus();
    box.setSelectionRange(place.from, place.to);
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each starter
  useEffect(() => {
    if (filledBy?.starter !== undefined) requestAnimationFrame(() => pick(places[0]));
  }, [filledBy]);

  return {
    // A click inside a blank takes the whole of it, so typing replaces it.
    onClick: () => {
      const box = field.current;
      if (box === null || box.selectionStart !== box.selectionEnd) return;
      pick(places.find(({ from, to }) => box.selectionStart > from && box.selectionStart < to));
    },
    // True when Tab moved to a blank.
    onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
      if (event.key !== "Tab" || places.length === 0) return false;
      const { selectionStart: from, selectionEnd: to } = event.currentTarget;
      const next = event.shiftKey
        ? places.findLast((place) => place.to <= from)
        : places.find((place) => place.from >= to);
      if (next === undefined) return false;
      event.preventDefault();
      pick(next);
      return true;
    },
  };
}
