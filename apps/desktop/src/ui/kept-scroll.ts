import { type RefObject, useLayoutEffect } from "react";

// Where a page's scroll areas were left; one at its end goes back to the end, as a chat does.
interface Left {
  top: number;
  atEnd: boolean;
}

// Per page, by each scroll area's place inside the page; kept for the session.
const kept = new Map<string, Map<string, Left>>();

// Content loads after the page opens, so a position waits this long for room to scroll to.
const RESTORE_FOR_MS = 2000;
const NEAR_END = 4;

function pathOf(root: Element, element: Element): string | undefined {
  const steps: number[] = [];
  let at: Element = element;
  while (at !== root) {
    const parent = at.parentElement;
    if (parent === null) return undefined;
    steps.push(Array.prototype.indexOf.call(parent.children, at));
    at = parent;
  }
  return steps.reverse().join("/");
}

function find(root: Element, path: string): Element | undefined {
  let at: Element | undefined = root;
  for (const step of path === "" ? [] : path.split("/")) at = at?.children[Number(step)];
  return at;
}

// Every page keeps its scroll: going back to it, or to it again, opens it where it was left.
export function useKeptScroll(root: RefObject<HTMLElement | null>, page: string) {
  useLayoutEffect(() => {
    const container = root.current;
    if (container === null) return;
    const positions = kept.get(page) ?? new Map<string, Left>();
    kept.set(page, positions);
    const waiting = new Map(positions);
    const started = performance.now();
    let frame = 0;

    const stop = () => {
      waiting.clear();
      cancelAnimationFrame(frame);
    };
    const restore = () => {
      for (const [path, left] of waiting) {
        const element = find(container, path);
        if (element === undefined) continue;
        const room = element.scrollHeight - element.clientHeight;
        if (left.atEnd) element.scrollTop = room;
        else if (room >= left.top) {
          element.scrollTop = left.top;
          waiting.delete(path);
        }
      }
      if (waiting.size > 0 && performance.now() - started < RESTORE_FOR_MS) {
        frame = requestAnimationFrame(restore);
      } else waiting.clear();
    };

    // The user's own scrolling ends the restore at once.
    const onScroll = (event: Event) => {
      if (waiting.size > 0 || !(event.target instanceof Element)) return;
      const target = event.target;
      const path = pathOf(container, target);
      if (path === undefined) return;
      if (target.scrollTop === 0) positions.delete(path);
      else {
        const atEnd = target.scrollHeight - target.clientHeight - target.scrollTop < NEAR_END;
        positions.set(path, { top: target.scrollTop, atEnd });
      }
    };
    const inputs = ["wheel", "pointerdown", "keydown", "touchstart"] as const;
    container.addEventListener("scroll", onScroll, { capture: true, passive: true });
    for (const input of inputs) {
      container.addEventListener(input, stop, { capture: true, passive: true });
    }
    if (waiting.size > 0) restore();
    return () => {
      stop();
      container.removeEventListener("scroll", onScroll, { capture: true });
      for (const input of inputs) container.removeEventListener(input, stop, { capture: true });
    };
  }, [root, page]);
}
