import { QUIET_AFTER_MS } from "@office-town/contract";
import { ChevronDown, ChevronRight, LoaderCircle } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { nameOf } from "../../store/agent-names.ts";
import { useApp } from "../../store/app-store.ts";
import { standsAlone } from "../../trace/blocks.ts";
import { agentState, progressOf, stageOf } from "../../trace/progress.ts";
import { latestNews } from "../../trace/trace.ts";
import { Ticking } from "../../ui/Ticking.tsx";
import { useMinutesSince } from "../requests/RequestCard.tsx";
import styles from "./Trace.module.css";
import type { Place } from "./TraceItems.tsx";

// Enough to fill the box many times over; the cut is at a line break, so no shown line re-wraps.
const THINKING_KEPT = 4000;

function thinkingTail(text: string): string {
  if (text.length <= THINKING_KEPT) return text;
  const start = text.indexOf("\n", text.length - THINKING_KEPT);
  return start === -1 ? text : text.slice(start + 1);
}

// The thinking as it comes, pinned to its newest line.
function Thinking({ sessionId }: { sessionId: string }) {
  const text = useApp((state) => state.liveText[sessionId]?.thinking) ?? "";
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef<HTMLParagraphElement>(null);
  // The top fades only once older lines have scrolled out of view.
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again whenever the text grows
  useLayoutEffect(() => {
    if (box.current === null || shown.current === null) return;
    const clipped = shown.current.offsetHeight > box.current.clientHeight;
    box.current.dataset.clipped = String(clipped);
  }, [text]);
  return (
    <div ref={box} className={styles.thinking}>
      <p ref={shown}>{thinkingTail(text)}</p>
    </div>
  );
}

interface Line {
  text: string;
  since?: string | undefined;
}

// The one line that says what the agent is doing now: its running step, "Thinking" or "Working".
// "Mira: no update for 30 minutes" once an open turn has had no event, no sub-agent and nothing
// asked. A turn between visible steps says it is working: the model may be writing a step that
// some providers, such as OpenCode, send only once it is complete.
function useLiveLine(place: Place): Line | undefined {
  const session = useApp((state) => state.sessions[place.sessionId]);
  const trace = useApp((state) => state.traces[place.sessionId]);
  const latest = useApp((state) => {
    const of = state.traces[place.sessionId];
    return of === undefined ? undefined : latestNews(of, state.liveText[place.sessionId]);
  });
  const writing = useApp((state) => (state.liveText[place.sessionId]?.streaming[""] ?? "") !== "");
  const name = useApp((state) =>
    session === undefined ? undefined : nameOf(state.agents[session.agentId]),
  );
  const asking = useApp((state) =>
    Object.values(state.waiting).some(({ event }) => event.sessionId === place.sessionId),
  );
  const minutes = useMinutesSince(latest ?? new Date().toISOString());
  if (session === undefined || trace === undefined) return undefined;
  const open = session.status === "running" && trace.turnOpen && !asking;
  const progress = progressOf(trace);
  if (open && minutes >= QUIET_AFTER_MS / 60_000 && progress.subAgents.length === 0) {
    return { text: `${name ?? "This agent"}: no update for ${minutes} minutes` };
  }
  const stage = stageOf(agentState(session, trace, false), trace);
  if (stage !== undefined) return { text: stage };
  if (!open || writing) return undefined;
  const { current } = progress;
  // One that stands alone, such as a sub-agent's card, says for itself that it runs.
  if (current !== undefined) {
    return trace.order.includes(current.id) && !standsAlone(trace, current)
      ? { text: current.title, since: current.startedAt }
      : undefined;
  }
  return trace.answered ? { text: "Working", since: latest } : undefined;
}

export function Stage({ place }: { place: Place }) {
  const line = useLiveLine(place);
  const thinks = useApp((state) => state.liveText[place.sessionId]?.thinking !== undefined);
  const [open, setOpen] = useState(false);
  if (line === undefined) return null;
  const Chevron = open ? ChevronDown : ChevronRight;
  const words = (
    <>
      <LoaderCircle size={14} className={`${styles.running} spin`} aria-hidden />
      <span className={`${styles.liveWords} shimmer`}>{line.text}</span>
      {line.since === undefined ? null : <Ticking since={line.since} className={styles.meta} />}
      {thinks ? <Chevron size={14} className={styles.quiet} aria-hidden /> : null}
    </>
  );
  return (
    <div className={styles.stage} role="status">
      {thinks ? (
        <button
          type="button"
          className={styles.stageLine}
          aria-expanded={open}
          title={open ? "Hide its thinking" : "Read its thinking"}
          onClick={() => setOpen(!open)}
        >
          {words}
        </button>
      ) : (
        <div className={styles.stageLine}>{words}</div>
      )}
      {thinks && open ? <Thinking sessionId={place.sessionId} /> : null}
    </div>
  );
}
