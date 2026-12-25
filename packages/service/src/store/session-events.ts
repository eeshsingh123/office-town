import type { SessionEvent, SessionRecord } from "@office-town/contract";
import type { Store } from "./store.ts";

const PAGE = 1_000;

export function eventsOf(store: Store, sessionId: string): SessionEvent[] {
  const events: SessionEvent[] = [];
  let after = 0;
  for (;;) {
    const page = store.readEvents({ after, limit: PAGE, sessionId });
    events.push(...page.map((stored) => stored.event));
    if (page.length < PAGE) return events;
    after = page.at(-1)?.position ?? after;
  }
}

export const userMessages = (events: SessionEvent[]) =>
  events.flatMap((event) =>
    event.type === "message" && event.payload.role === "user" ? [event.payload] : [],
  );

// The conversation a session holds in its AI app. One that ended before the app answered still
// knows which it was to continue; undefined when it never had one.
export const conversationOf = (session: SessionRecord): string | undefined =>
  session.harnessSessionId ?? session.options.resumeSessionId;

// Whether the session failed because its AI app no longer has the conversation.
export function conversationLost(store: Store, session: SessionRecord): boolean {
  if (session.harnessSessionId !== undefined) return false;
  return eventsOf(store, session.id).some(
    (event) => event.type === "error" && event.payload.conversationLost === true,
  );
}

// The user messages a session never read: the last ones its final waiting count names (D-134), those
// kept once it had ended or that it never answered, or all of them when it ended before its AI app answered.
export function unreadMessages(store: Store, session: SessionRecord) {
  const events = eventsOf(store, session.id);
  if (session.harnessSessionId === undefined) return userMessages(events);
  const last = events.findLast((event) => event.type === "message.waiting");
  const count = last?.type === "message.waiting" ? last.payload.count : 0;
  const end = events.findLastIndex(({ type }) => type === "session.ended");
  const ended = events[end];
  const unanswered = ended?.type === "session.ended" && ended.payload.unanswered === true;
  const lastTurn = events.findLastIndex(({ type }) => type.startsWith("turn."));
  const from = unanswered ? lastTurn : end === -1 ? events.length : end;
  const unread = Math.max(count, userMessages(events.slice(from + 1)).length);
  return unread === 0 ? [] : userMessages(events).slice(-unread);
}
