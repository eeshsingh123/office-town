import { navigate, useApp } from "../../store/app-store.ts";
import { writeDraft } from "../../store/drafts.ts";
import { TARGET_DRAFT } from "./targets.ts";

// Puts the cursor at the end of the task box: at once when the box is on screen, and again on the
// next frame, after a menu that just closed (Ctrl K) has handed the focus back.
function focusTaskBox(): void {
  const put = () => {
    const box = document.getElementById("task-prompt");
    if (!(box instanceof HTMLTextAreaElement) || document.activeElement === box) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
    box.focus({ preventScroll: true });
    box.setSelectionRange(box.value.length, box.value.length);
  };
  put();
  requestAnimationFrame(put);
}

// Every New task goes through here. `target` is a department's id, or SOLO, CHIEF, PROPOSE.
// It always opens the New task page, from Home too, so the button does one thing everywhere;
// Home's box shares the same draft, so what was typed comes along.
export function startNewTask(target?: string): void {
  if (target !== undefined) writeDraft(TARGET_DRAFT, target);
  if (useApp.getState().view.name !== "new-task") navigate({ name: "new-task" });
  focusTaskBox();
}
