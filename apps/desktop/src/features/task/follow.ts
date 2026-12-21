import { useLayoutEffect, useState } from "react";
import { useApp } from "../../store/app-store.ts";

// How close to the end, in pixels, still counts as reading the latest.
const FOLLOW_SLACK = 80;

// Where the reader left each chat; a chat left at its end is not here, and follows new content.
const places = new Map<string, number>();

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
  useLayoutEffect(() => {
    const place = places.get(chat);
    if (element !== null && place !== undefined) element.scrollTop = place;
    setAway(place !== undefined);
  }, [element, chat]);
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
    if (element === null) return;
    const left = element.scrollHeight - element.scrollTop - element.clientHeight;
    if (left < FOLLOW_SLACK) places.delete(chat);
    else places.set(chat, element.scrollTop);
    setAway(left >= FOLLOW_SLACK);
  };
  const toEnd = () => {
    places.delete(chat);
    setAway(false);
    // At once, not smoothly: the scrolls of a glide would count as reading away again.
    if (element !== null) element.scrollTop = element.scrollHeight;
  };
  return { ref: setElement, onScroll, away, toEnd };
}
