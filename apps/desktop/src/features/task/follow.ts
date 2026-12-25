import { useLayoutEffect, useRef, useState } from "react";
import { useApp } from "../../store/app-store.ts";
import { keepsOwnScroll } from "../../ui/kept-scroll.ts";

// How close to the end, in pixels, still counts as reading the latest.
const FOLLOW_SLACK = 80;

// The block at the top of the view and how far into it, as pixels alone would land elsewhere once
// more work is drawn above. `top` stands in when the block is no longer there.
interface Place {
  block: string | undefined;
  offset: number;
  top: number;
}

// Where the reader left each chat; a chat left at its end is not here, and follows new content.
const places = new Map<string, Place>();

export const isLeftPartway = (chat: string): boolean => places.has(chat);

function placeIn(scroller: HTMLElement): Place {
  const edge = scroller.getBoundingClientRect().top;
  for (const slot of scroller.querySelectorAll<HTMLElement>("[data-block]")) {
    const box = slot.firstElementChild?.getBoundingClientRect();
    if (box !== undefined && box.bottom > edge) {
      return { block: slot.dataset.block, offset: box.top - edge, top: scroller.scrollTop };
    }
  }
  return { block: undefined, offset: 0, top: scroller.scrollTop };
}

function scrollToPlace(scroller: HTMLElement, place: Place): void {
  // Nothing drawn yet: there is no room to scroll, and the place would be lost.
  if (scroller.querySelector("[data-block]") === null) return;
  const slot =
    place.block === undefined
      ? null
      : scroller.querySelector(`[data-block="${CSS.escape(place.block)}"]`);
  const box = slot?.firstElementChild?.getBoundingClientRect();
  if (box === undefined) {
    scroller.scrollTop = place.top;
    return;
  }
  // A block opened then and folded now is shorter, so never past its end.
  const offset = Math.max(place.offset, -box.height);
  scroller.scrollTop += box.top - scroller.getBoundingClientRect().top - offset;
}

// How far the agent's text and thinking have come, so a chat follows them as they grow.
export function useStreamedLength(sessionId: string | undefined): string {
  return useApp((state) => {
    const live = sessionId === undefined ? undefined : state.liveText[sessionId];
    return `${live?.streaming[""]?.length}:${live?.thinking?.length}`;
  });
}

// One scroller can show many chats, so each keeps its own place under `chat`. `away` says the
// reader has scrolled up from the end, and `toEnd` takes them back there.
export function useFollow(chat: string, content: unknown) {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [away, setAway] = useState(false);
  // Pictures and fonts still move a chat after it is drawn, so its place is held until the reader
  // does something.
  const holding = useRef(false);
  useLayoutEffect(() => {
    if (element !== null) keepsOwnScroll.add(element);
  }, [element]);
  useLayoutEffect(() => {
    const place = places.get(chat);
    setAway(place !== undefined);
    if (element === null || place === undefined) return;
    holding.current = true;
    const hold = () => {
      if (holding.current) scrollToPlace(element, place);
    };
    const letGo = () => {
      if (element.querySelector("[data-block]") !== null) holding.current = false;
    };
    hold();
    const observer = new ResizeObserver(hold);
    observer.observe(element);
    for (const child of element.children) observer.observe(child);
    const inputs = ["wheel", "pointerdown", "keydown", "touchstart"] as const;
    for (const input of inputs) {
      window.addEventListener(input, letGo, { capture: true, passive: true });
    }
    return () => {
      holding.current = false;
      observer.disconnect();
      for (const input of inputs) window.removeEventListener(input, letGo, { capture: true });
    };
  }, [element, chat]);
  // Called in the commit that draws the chat, so it is never seen anywhere but in its place.
  const drawn = () => {
    if (element === null) return;
    const place = places.get(chat);
    if (place === undefined) element.scrollTop = element.scrollHeight;
    else scrollToPlace(element, place);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs again whenever the content grows
  useLayoutEffect(() => {
    if (element !== null && !places.has(chat)) element.scrollTop = element.scrollHeight;
  }, [element, chat, content]);
  // Files or a long message grow the box under the chat; a reader at the end stays there.
  useLayoutEffect(() => {
    if (element === null) return;
    const observer = new ResizeObserver(() => {
      if (!places.has(chat)) element.scrollTop = element.scrollHeight;
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [element, chat]);
  const onScroll = () => {
    if (element === null || holding.current) return;
    const left = element.scrollHeight - element.scrollTop - element.clientHeight;
    if (left < FOLLOW_SLACK) places.delete(chat);
    else places.set(chat, placeIn(element));
    setAway(left >= FOLLOW_SLACK);
  };
  const toEnd = () => {
    holding.current = false;
    places.delete(chat);
    setAway(false);
    // At once, not smoothly: the scrolls of a glide would count as reading away again.
    if (element !== null) element.scrollTop = element.scrollHeight;
  };
  return { ref: setElement, onScroll, away, toEnd, drawn };
}
