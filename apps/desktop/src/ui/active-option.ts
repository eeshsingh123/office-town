import { useEffect } from "react";

// The option the arrow keys moved to stays in sight in a list that scrolls; the caret stays in the
// box, so the browser does not do it on its own.
export function useActiveOptionInView(optionId: string | undefined) {
  useEffect(() => {
    if (optionId === undefined) return;
    document.getElementById(optionId)?.scrollIntoView({ block: "nearest" });
  }, [optionId]);
}
