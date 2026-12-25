import type { SessionRecord } from "@office-town/contract";
import { Check, CircleDashed, CircleMinus, Copy, LoaderCircle, X } from "lucide-react";
import { Fragment, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { nameOf } from "../../store/agent-names.ts";
import { useApp } from "../../store/app-store.ts";
import { loadTrace, useTraces } from "../../store/live.ts";
import { isOpen } from "../../store/records.ts";
import { toBlocks } from "../../trace/blocks.ts";
import type { Trace } from "../../trace/trace.ts";
import { copyText } from "../../ui/ActionMenu.tsx";
import { Button } from "../../ui/Button.tsx";
import { clockTime } from "../../ui/format.ts";
import { isLeftPartway } from "./follow.ts";
import { Stage } from "./Stage.tsx";
import task from "./TaskView.module.css";
import styles from "./Trace.module.css";
import { ItemView, type Place, StepRun, Streaming } from "./TraceItems.tsx";

function StepHeading({ trace, stepId }: { trace: Trace; stepId: string }) {
  const index = trace.plan.findIndex((step) => step.id === stepId);
  const step = trace.plan[index];
  if (step === undefined) return null;
  const icon =
    step.status === "completed" ? (
      <Check size={14} className={styles.ok} aria-label="Done" />
    ) : step.status === "in_progress" ? (
      <LoaderCircle size={14} className={`${styles.running} spin`} aria-label="In progress" />
    ) : (
      <CircleDashed size={14} className={styles.quiet} aria-label="Not started" />
    );
  return (
    <h3 className={styles.step}>
      {icon}
      <span className={styles.stepNumber}>{index + 1}</span>
      {step.title}
    </h3>
  );
}

function SessionEnd({ session, trace }: { session: SessionRecord; trace: Trace }) {
  const stoppedBy = trace.ended?.stoppedBy;
  const lead = useApp((state) =>
    stoppedBy === undefined ? undefined : (nameOf(state.agents[stoppedBy.agentId]) ?? "its lead"),
  );
  // A finished run says nothing more: the header's status and the message box say it.
  switch (session.status) {
    case "starting":
    case "running":
    case "exited":
      return null;
    case "stopped":
      return (
        <p className={styles.ended}>
          <CircleMinus size={14} aria-hidden />
          {stoppedBy === undefined ? "Stopped" : `Stopped by ${lead}: ${stoppedBy.reason}`}
        </p>
      );
    case "failed":
      return (
        <p className={`${styles.ended} ${styles.error}`}>
          <X size={14} aria-hidden />
          Failed
          {trace.ended?.exitCode == null ? "" : ` with exit code ${trace.ended.exitCode}`}
        </p>
      );
    case "interrupted":
      return (
        <p className={styles.ended}>
          <CircleMinus size={14} aria-hidden />
          Stopped when the app closed
        </p>
      );
  }
}

// A long chat opens on its latest work; each "Show earlier" draws this many more blocks. A block
// can fold a hundred steps, so these are fewer than they look.
const FIRST_BLOCKS = 30;
const MORE_BLOCKS = 50;

// Runs asked for before it is known they are needed, so loading does not stop between them.
const AHEAD = 2;

// Where the drawn part of a run starts: a session, and how many of its first blocks are left out.
interface Start {
  index: number;
  skip: number;
}

// Steps back `count` blocks from `from`, or from the end. A trace not in yet stops it there, and
// the start is not settled.
function stepBack(
  lengths: readonly (number | undefined)[],
  from: Start | undefined,
  count: number,
): { start: Start; settled: boolean } {
  let index = from?.index ?? lengths.length - 1;
  let before = from === undefined ? lengths[index] : from.skip;
  let left = count;
  while (before !== undefined) {
    if (before >= left) return { start: { index, skip: before - left }, settled: true };
    left -= before;
    if (index === 0) return { start: { index, skip: 0 }, settled: true };
    index -= 1;
    before = lengths[index];
  }
  return { start: { index, skip: 0 }, settled: false };
}

// Where each chat was drawn from, so one left partway draws the same blocks again.
const drawnFrom = new Map<string, Start>();

// An agent's sessions in a task, oldest first, drawn from its latest work on. Its runs load one by
// one, so nothing is drawn until all that will show is in: then it appears once, in place.
export function AgentTrace({
  chat,
  sessions,
  settled,
  onDrawn,
}: {
  // The name its scroll place is kept under (useFollow).
  chat: string;
  sessions: readonly SessionRecord[];
  // Nothing is being written, so the last reply is the final one.
  settled: boolean;
  onDrawn: () => void;
}) {
  // Fixed once drawn, so new steps of a live run never push the top away.
  const [start, setStart] = useState<Start>();
  // What to draw from next: where the reader left the chat, or more of it on "Show earlier".
  const [left] = useState(() => (isLeftPartway(chat) ? drawnFrom.get(chat) : undefined));
  const [wanted, setWanted] = useState<{ from: Start | undefined; more: number } | undefined>(
    left === undefined ? { from: undefined, more: FIRST_BLOCKS } : { from: left, more: 0 },
  );
  // A run that could not be loaded says so in its place, and holds up nothing.
  const lengths = useApp(
    useShallow((state) =>
      sessions.map(({ id }) => {
        const trace = state.traces[id];
        if (trace !== undefined) return toBlocks(trace).length;
        return state.traceErrors[id] === undefined ? undefined : 0;
      }),
    ),
  );
  const next = wanted === undefined ? undefined : stepBack(lengths, wanted.from, wanted.more);
  // Only what is still to be drawn: a session that starts later loads in the drawn chat.
  const until = start === undefined ? sessions.length : start.index;
  const firstAsked =
    next === undefined ? 0 : Math.max(0, next.start.index - (next.settled ? 0 : AHEAD));
  const coming = next === undefined ? [] : sessions.slice(firstAsked, until);
  // Newest first, as that one is always shown.
  useTraces(coming.map((session) => session.id).reverse());
  const ready =
    next?.settled === true && !lengths.slice(next.start.index, until).includes(undefined);
  if (ready) {
    setStart(next.start);
    setWanted(undefined);
  }
  useEffect(() => {
    if (start !== undefined) drawnFrom.set(chat, start);
  }, [chat, start]);
  const drawn = start !== undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, in the commit that draws the chat
  useLayoutEffect(() => {
    if (drawn) onDrawn();
  }, [drawn]);
  if (start === undefined) return <p className={styles.loading}>Loading</p>;
  return (
    <>
      {start.index > 0 || start.skip > 0 ? (
        <div className={styles.earlier}>
          <Button
            variant="ghost"
            disabled={wanted !== undefined}
            onClick={() => setWanted({ from: start, more: MORE_BLOCKS })}
          >
            Show earlier
          </Button>
        </div>
      ) : null}
      {sessions.slice(start.index).map((session, offset) => (
        <Fragment key={session.id}>
          {start.index + offset === 0 ? null : (
            <div className={task.divider}>Continued at {clockTime(session.createdAt)}</div>
          )}
          <SessionTrace
            session={session}
            skip={offset === 0 ? start.skip : 0}
            final={settled && start.index + offset === sessions.length - 1}
          />
        </Fragment>
      ))}
    </>
  );
}

// Copies the last reply as Markdown; every other message has Copy in its menu.
function CopyReply({ trace, id }: { trace: Trace; id: string }) {
  const item = trace.items.get(id);
  if (item?.kind !== "message" || item.role !== "assistant" || item.origin !== undefined) {
    return null;
  }
  return (
    <button type="button" className={styles.copyReply} onClick={() => copyText(item.text)}>
      <Copy size={13} aria-hidden />
      Copy
    </button>
  );
}

function SessionTrace({
  session,
  skip,
  final,
}: {
  session: SessionRecord;
  skip: number;
  final: boolean;
}) {
  const trace = useApp((state) => state.traces[session.id]);
  const error = useApp((state) => state.traceErrors[session.id]);
  useTraces([session.id]);
  const blocks = useMemo(
    () => (trace === undefined ? [] : toBlocks(trace).slice(skip)),
    [trace, skip],
  );
  const last = blocks.at(-1);
  const place: Place = useMemo(() => ({ sessionId: session.id, live: isOpen(session) }), [session]);

  if (trace === undefined) {
    if (error === undefined) return <p className={styles.notice}>Loading</p>;
    return (
      <p className={`${styles.notice} ${styles.error}`}>
        This part of the activity could not be loaded: {error}
        <Button variant="ghost" onClick={() => loadTrace(session.id)}>
          Try again
        </Button>
      </p>
    );
  }
  return (
    <div className={styles.trace}>
      {blocks.map((block, index) =>
        block.kind === "item" ? (
          <div key={block.id} data-block={block.id} className={styles.block}>
            <ItemView id={block.id} place={place} />
          </div>
        ) : (
          <div key={block.ids[0]} data-block={block.ids[0]}>
            {/* The first block shown names its step, even when the heading was above it. */}
            {(block.showsStep || (index === 0 && skip > 0)) && block.stepId !== undefined ? (
              <StepHeading trace={trace} stepId={block.stepId} />
            ) : null}
            <StepRun ids={block.ids} alone={block.alone} place={place} />
          </div>
        ),
      )}
      {final && last?.kind === "item" ? <CopyReply trace={trace} id={last.id} /> : null}
      <Stage place={place} />
      <Streaming place={place} />
      <SessionEnd session={session} trace={trace} />
    </div>
  );
}
