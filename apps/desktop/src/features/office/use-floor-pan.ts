import { type RefObject, useEffect } from "react";

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.closest("input, textarea, select") !== null);

// Space held over the floor, or the middle button, drags the floor around as a design board does.
// Space only counts while the pointer is over the floor, so it still types and presses elsewhere.
export function useFloorPan(floor: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const scroller = floor.current?.parentElement;
    if (scroller === null || scroller === undefined) return;
    let over = false;
    let held = false;
    let from: { x: number; y: number; left: number; top: number } | undefined;
    const show = () => {
      scroller.dataset.pan = from !== undefined ? "moving" : held ? "ready" : "";
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== " " || !over || typing(event.target)) return;
      event.preventDefault();
      if (held) return;
      held = true;
      show();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key !== " " || !held) return;
      event.preventDefault();
      held = false;
      show();
    };
    const onDown = (event: PointerEvent) => {
      if (!(held && event.button === 0) && event.button !== 1) return;
      event.preventDefault();
      event.stopPropagation();
      scroller.setPointerCapture(event.pointerId);
      from = {
        x: event.clientX,
        y: event.clientY,
        left: scroller.scrollLeft,
        top: scroller.scrollTop,
      };
      show();
    };
    const onMove = (event: PointerEvent) => {
      if (from === undefined) return;
      scroller.scrollLeft = from.left - (event.clientX - from.x);
      scroller.scrollTop = from.top - (event.clientY - from.y);
    };
    const onUp = () => {
      if (from === undefined) return;
      from = undefined;
      show();
    };
    const onEnter = () => {
      over = true;
    };
    const onLeave = () => {
      over = false;
    };
    const onBlur = () => {
      held = false;
      from = undefined;
      show();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    scroller.addEventListener("pointerdown", onDown, { capture: true });
    scroller.addEventListener("pointermove", onMove);
    scroller.addEventListener("pointerup", onUp);
    scroller.addEventListener("pointercancel", onUp);
    scroller.addEventListener("pointerenter", onEnter);
    scroller.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      scroller.removeEventListener("pointerdown", onDown, { capture: true });
      scroller.removeEventListener("pointermove", onMove);
      scroller.removeEventListener("pointerup", onUp);
      scroller.removeEventListener("pointercancel", onUp);
      scroller.removeEventListener("pointerenter", onEnter);
      scroller.removeEventListener("pointerleave", onLeave);
      delete scroller.dataset.pan;
    };
  }, [floor]);
}
