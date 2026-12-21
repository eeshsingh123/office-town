import { findNamed, QUIET_AFTER_MS } from "@office-town/contract";
import {
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleMinus,
  Clock,
  FileText,
  Globe,
  Lightbulb,
  LoaderCircle,
  type LucideIcon,
  MoveRight,
  Pencil,
  Search,
  SquareTerminal,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { memo, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { api } from "../../api/client.ts";
import { nameOf } from "../../store/agent-names.ts";
import { useApp } from "../../store/app-store.ts";
import { useTraces } from "../../store/live.ts";
import { CONTINUED_LINE } from "../../trace/activity.ts";
import { describeActions, settledByLevel } from "../../trace/blocks.ts";
import { agentState, progressOf, stageOf } from "../../trace/progress.ts";
import { delegatedTo } from "../../trace/team-tools.ts";
import {
  latestNews,
  type TraceAction,
  type TraceItem,
  type TraceMessage,
  type TraceRequest,
} from "../../trace/trace.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { byteSize, elapsed } from "../../ui/format.ts";
import { Markdown, StreamedMarkdown } from "../../ui/Markdown.tsx";
import { Ticking } from "../../ui/Ticking.tsx";
import { SentFiles, useFileUses } from "../attachments/SentFiles.tsx";
import { MessageMenu } from "../chat/MessageMenu.tsx";
import { TaggedText, useKnownPeople, useKnownTags } from "../chat/Tags.tsx";
import { AppLogo } from "../connectors/AppLogo.tsx";
import { ShownResult } from "../outputs/OutputCards.tsx";
import { RequestCard, useMinutesSince } from "../requests/RequestCard.tsx";
import { requestSummary } from "../requests/summary.ts";
import { useYourName, YouAvatar } from "../you/YouAvatar.tsx";
import { useMemberLinks } from "./members.ts";
import { SubAgentCard } from "./SubAgentCard.tsx";
import styles from "./Trace.module.css";

const KIND_ICONS: Record<TraceAction["actionKind"], LucideIcon> = {
  read: FileText,
  edit: Pencil,
  delete: Trash2,
  move: MoveRight,
  search: Search,
  execute: SquareTerminal,
  fetch: Globe,
  think: Lightbulb,
  delegate: Bot,
  other: Wrench,
};
const INPUT_PREVIEW = 2000;

export interface Place {
  sessionId: string;
  // An action left running in a session that is no longer open was interrupted.
  live: boolean;
}

function useItem(sessionId: string, id: string): TraceItem | undefined {
  return useApp((state) => state.traces[sessionId]?.items.get(id));
}

function useStreaming(sessionId: string, key: string): string | undefined {
  return useApp((state) => state.liveText[sessionId]?.streaming[key]);
}

export function Streaming({ place, parent = "" }: { place: Place; parent?: string }) {
  const text = useStreaming(place.sessionId, parent);
  if (text === undefined) return null;
  return (
    <div className={styles.text} aria-live="polite">
      <StreamedMarkdown text={text} />
      <span className={styles.caret} aria-hidden />
    </div>
  );
}

// Enough to fill the box many times over; the cut is at a line break, so no shown line re-wraps.
const THINKING_KEPT = 4000;

function thinkingTail(text: string): string {
  if (text.length <= THINKING_KEPT) return text;
  const start = text.indexOf("\n", text.length - THINKING_KEPT);
  return start === -1 ? text : text.slice(start + 1);
}

// The thinking as it comes, pinned to its newest line; the whole of it folds into a line once done.
function Thinking({ text }: { text: string }) {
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

// "Mira: no news for 30 minutes." An open turn with no event, no sub-agent and nothing asked.
// Short of that, a turn between visible steps says it is working: the model may be writing a
// step that some providers, such as OpenCode, send only once it is complete.
function useTurnLine(place: Place): { quiet?: string; working?: string; since?: string } {
  const session = useApp((state) => state.sessions[place.sessionId]);
  const trace = useApp((state) => state.traces[place.sessionId]);
  const live = useApp((state) => state.liveText[place.sessionId]);
  const name = useApp((state) =>
    session === undefined ? undefined : nameOf(state.agents[session.agentId]),
  );
  const asking = useApp((state) =>
    Object.values(state.waiting).some(({ event }) => event.sessionId === place.sessionId),
  );
  const latest = trace === undefined ? undefined : latestNews(trace, live);
  const minutes = useMinutesSince(latest ?? new Date().toISOString());
  if (session?.status !== "running" || trace?.turnOpen !== true || asking) return {};
  const progress = progressOf(trace);
  if (minutes >= QUIET_AFTER_MS / 60_000 && progress.subAgents.length === 0) {
    return { quiet: `${name ?? "This agent"}: no news for ${minutes} minutes` };
  }
  const between =
    trace.answered &&
    !trace.thinking &&
    (live?.streaming[""] ?? "") === "" &&
    progress.current === undefined;
  if (!between) return {};
  // The time since the last update counts up beside it.
  return { working: "Working", ...(latest === undefined ? {} : { since: latest }) };
}

export function Stage({ place }: { place: Place }) {
  const session = useApp((state) => state.sessions[place.sessionId]);
  const trace = useApp((state) => state.traces[place.sessionId]);
  const thinking = useApp((state) => state.liveText[place.sessionId]?.thinking);
  const { quiet, working, since } = useTurnLine(place);
  const named =
    quiet ??
    (session === undefined ? undefined : stageOf(agentState(session, trace, false), trace));
  const stage = named ?? working;
  if (stage === undefined) return null;
  return (
    <div className={styles.stage} role="status">
      <div className={styles.stageLine}>
        <LoaderCircle size={14} className={`${styles.running} spin`} aria-hidden />
        <span className={`${styles.rowTitle} ${styles.summary}`}>{stage}</span>
        {named === undefined && since !== undefined ? (
          <Ticking since={since} className={styles.meta} />
        ) : null}
      </div>
      {thinking === undefined ? null : <Thinking text={thinking} />}
    </div>
  );
}

// A queued update has reached its worker once a turn of the worker's starts after it was sent.
function useUpdateTaken(action: TraceAction, sessionId: string): boolean {
  const workerSessions = useApp(
    useShallow((state) => {
      if (!action.queued) return [];
      const name = delegatedTo(action.input);
      const worker = findNamed(Object.values(state.agents), name);
      const taskId = state.sessions[sessionId]?.taskId;
      return Object.values(state.sessions)
        .filter((session) => session.agentId === worker?.id && session.taskId === taskId)
        .map((session) => session.id);
    }),
  );
  useTraces(workerSessions);
  return useApp((state) =>
    workerSessions.some((id) => (state.traces[id]?.turnStartedAt ?? "") >= action.startedAt),
  );
}

function ActionStatus({
  action,
  live,
  taken,
}: {
  action: TraceAction;
  live: boolean;
  taken: boolean;
}) {
  if (action.queued && !taken) {
    return <Clock size={14} className={styles.quiet} aria-label="Queued" />;
  }
  if (action.status === "completed")
    return <Check size={14} className={styles.ok} aria-label="Done" />;
  // The row's title says "Failed:" in words.
  if (action.status === "failed") return <X size={14} className={styles.bad} aria-hidden />;
  if (!live) return <CircleMinus size={14} className={styles.quiet} aria-label="Interrupted" />;
  return <LoaderCircle size={14} className={`${styles.running} spin`} aria-label="Running" />;
}

function preview(input: unknown): string | undefined {
  if (input === undefined || input === null) return undefined;
  const text = typeof input === "string" ? input : JSON.stringify(input, null, 2);
  if (text === "{}" || text === "") return undefined;
  return text.length > INPUT_PREVIEW ? `${text.slice(0, INPUT_PREVIEW)}…` : text;
}

// The rest of a long result is read from the core on request (D-30).
function OverflowNote({ action, onReadFull }: { action: TraceAction; onReadFull: () => void }) {
  const { overflow } = action;
  if (overflow === undefined) return null;
  const size = byteSize(overflow.bytes);
  if (action.resultSequence === undefined) {
    return <span className={styles.meta}>Showing the end of {size} of output.</span>;
  }
  return (
    <button type="button" className={styles.link} onClick={onReadFull}>
      {overflow.truncated
        ? `Show the part of ${size} that was kept`
        : `Show the full result (${size})`}
    </button>
  );
}

function ActionDetail({ action, sessionId }: { action: TraceAction; sessionId: string }) {
  const [full, setFull] = useState<string>();
  const [error, setError] = useState<string>();
  const input = preview(action.input);
  const shown = full ?? action.result ?? action.output;
  const { resultSequence } = action;
  const readFull = async () => {
    if (resultSequence === undefined) return;
    try {
      setFull(await api.readResult(sessionId, resultSequence));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    }
  };
  return (
    <div className={styles.detail}>
      {input === undefined ? null : (
        <>
          <span className={styles.detailLabel}>Input</span>
          <pre className={styles.code}>{input}</pre>
        </>
      )}
      {shown === undefined || shown === "" ? null : (
        <>
          <span className={styles.detailLabel}>
            {action.result === undefined ? "Output so far" : "Result"}
          </span>
          <pre className={styles.code}>{shown}</pre>
        </>
      )}
      {full === undefined ? <OverflowNote action={action} onReadFull={readFull} /> : null}
      {error === undefined ? null : <span className={styles.error}>{error}</span>}
    </div>
  );
}

const ActionRow = memo(function ActionRow({
  action,
  place,
}: {
  action: TraceAction;
  place: Place;
}) {
  const [open, setOpen] = useState(false);
  const taken = useUpdateTaken(action, place.sessionId);
  const Icon = KIND_ICONS[action.actionKind];
  // Its steps open in the side panel, so the trace keeps to the agent's own work.
  if (action.subAgent) return <SubAgentCard action={action} place={place} />;
  const failed = action.status === "failed";
  const running = action.status === "running" && place.live && !(action.queued && !taken);
  return (
    <div>
      <button
        type="button"
        className={styles.row}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {action.app === undefined ? (
          <Icon size={14} aria-hidden />
        ) : (
          <AppLogo app={action.app} size="sm" />
        )}
        <span className={`${styles.rowTitle} ${failed ? styles.bad : ""}`}>
          {failed ? "Failed: " : null}
          <span className={running ? "shimmer" : undefined}>
            {taken ? `Sent to ${delegatedTo(action.input)}` : action.title}
          </span>
        </span>
        {action.endedAt !== undefined ? (
          <span className={styles.meta}>{elapsed(action.startedAt, action.endedAt)}</span>
        ) : running ? (
          <Ticking since={action.startedAt} className={styles.meta} />
        ) : null}
        <ActionStatus action={action} live={place.live} taken={taken} />
      </button>
      {action.actionKind === "delegate" ? (
        <div className={styles.under}>
          <WorkerLink input={action.input} />
        </div>
      ) : null}
      {open ? <ActionDetail action={action} sessionId={place.sessionId} /> : null}
      {action.children.length === 0 && action.requestIds.length === 0 ? null : (
        <div className={styles.nest}>
          {action.children.map((id) => (
            <ItemView key={id} id={id} place={place} />
          ))}
          <Streaming place={place} parent={action.id} />
          {action.requestIds.map((id) => (
            <ItemView key={id} id={id} place={place} />
          ))}
        </div>
      )}
    </div>
  );
});

function resolutionText(request: TraceRequest): string | undefined {
  const { resolution, event } = request;
  if (resolution === undefined) return undefined;
  // An automation on Auto answered in the user's place (D-126).
  if ("answeredBy" in resolution && resolution.answeredBy === "automation") {
    return "Decided by Auto";
  }
  if (event.type === "proposal.requested") {
    if (!("outcome" in resolution)) return undefined;
    return PROPOSAL_OUTCOMES[resolution.outcome as keyof typeof PROPOSAL_OUTCOMES] ?? "Answered";
  }
  if (event.type === "permission.requested") {
    const option = event.payload.options.find(
      (candidate) => "optionId" in resolution && candidate.optionId === resolution.optionId,
    );
    if (resolution.outcome === "allowed") {
      if ("answeredBy" in resolution && resolution.answeredBy === "app") {
        return "Allowed by the connector's permission";
      }
      // An automation lets this app act without asking (D-129).
      if ("answeredBy" in resolution && resolution.answeredBy === "automation_app") {
        return "Allowed by this automation";
      }
      return `Allowed by you${option ? `: ${option.label}` : ""}`;
    }
    if (resolution.outcome !== "denied") return "Cancelled";
    return "answeredBy" in resolution && resolution.answeredBy === "app"
      ? "Blocked by the connector's permission"
      : "Denied";
  }
  if (resolution.outcome !== "answered" || !("answers" in resolution)) return "Not answered";
  return `Answered: ${(resolution.answers ?? []).flatMap((answer) => answer.selected).join(", ")}`;
}

const PROPOSAL_OUTCOMES = {
  approved: "Approved",
  revised: "Sent back with a note",
  declined: "Declined",
  cancelled: "Not answered",
};

// Once answered it shrinks to one line.
function RequestLine({ request, live }: { request: TraceRequest; live: boolean }) {
  if (settledByLevel(request)) return null;
  const resolved = resolutionText(request);
  if (resolved === undefined && live) return <RequestCard event={request.event} />;
  return (
    <div className={styles.request} id={request.id}>
      <span className={styles.rowTitle}>{requestSummary(request.event)}</span>
      <span>{resolved ?? "Not answered"}</span>
    </div>
  );
}

function WorkerLink({ input }: { input: unknown }) {
  const show = useMemberLinks();
  const name = delegatedTo(input);
  const worker = useApp((state) => findNamed(Object.values(state.agents), name));
  if (show === undefined || worker === undefined) return null;
  return (
    <button type="button" className={styles.link} onClick={() => show(worker.id)}>
      Open {nameOf(worker)}'s activity
    </button>
  );
}

function LeadLink({ agentId }: { agentId: string }) {
  const show = useMemberLinks();
  const lead = useApp((state) => state.agents[agentId]);
  if (show === undefined || lead === undefined) return null;
  return (
    <button type="button" className={styles.link} onClick={() => show(lead.id)}>
      Open {nameOf(lead)}'s activity
    </button>
  );
}

function MessageFiles({ item, sessionId }: { item: TraceMessage; sessionId: string }) {
  return <SentFiles uses={useFileUses(sessionId, item.id)} />;
}

// The user's own words sit on the right in their colour, apart from the agent's.
function UserSaid({ text, children }: { text: string; children?: ReactNode }) {
  const name = useYourName();
  const tags = useKnownTags();
  return (
    <div className={styles.user}>
      <div className={styles.userSaid}>
        <span className={styles.userName}>{name}</span>
        <MessageMenu text={text}>
          <div className={styles.userBubble}>
            <TaggedText text={text} tags={tags} />
          </div>
        </MessageMenu>
        {children}
      </div>
      <YouAvatar size={24} />
    </div>
  );
}

// Whether the agent has read it yet (D-134).
function noteOf(item: TraceMessage, live: boolean): string | undefined {
  if (item.unread !== true) return undefined;
  return live
    ? "Waiting for its current step to finish"
    : "Not read yet. The agent will read it when you resume the task.";
}

function UserMessage({ item, place }: { item: TraceMessage; place: Place }) {
  const note = noteOf(item, place.live);
  return (
    <UserSaid text={item.text}>
      <MessageFiles item={item} sessionId={place.sessionId} />
      {note === undefined ? null : <span className={styles.userNote}>{note}</span>}
    </UserSaid>
  );
}

// The task's first brief carries the user's prompt, which then opens the page in their words. A
// piece of a chief's plan was written by the chief, so it has none.
function useOpeningPrompt(sessionId: string, text: string): string | undefined {
  return useApp(
    (state) =>
      Object.values(state.tasks).find(
        ({ task, sessionIds }) =>
          task.parentTaskId === undefined &&
          sessionIds[0] === sessionId &&
          task.prompt.trim() !== "" &&
          text.includes(task.prompt.trim()),
      )?.task.prompt,
  );
}

function Brief({ item, sessionId }: { item: TraceMessage; sessionId: string }) {
  const prompt = useOpeningPrompt(sessionId, item.text);
  if (item.origin?.kind !== "brief") return null;
  const { from, summary } = item.origin;
  if (prompt === undefined) {
    return (
      <>
        <FromOffice summary={`Task: ${summary}`} text={item.text} />
        <MessageFiles item={item} sessionId={sessionId} />
        {from === undefined ? null : <LeadLink agentId={from} />}
      </>
    );
  }
  return (
    <>
      <UserSaid text={prompt}>
        <MessageFiles item={item} sessionId={sessionId} />
      </UserSaid>
      <FromOffice summary={`Full brief: ${summary}`} text={item.text} />
    </>
  );
}

function Result({ item }: { item: TraceMessage }) {
  const show = useMemberLinks();
  const origin = item.origin?.kind === "result" ? item.origin : undefined;
  const worker = useApp((state) =>
    origin === undefined ? undefined : state.agents[origin.agentId],
  );
  // Every milestone met: done at once, with no check by the lead (D-95).
  const accepted = useApp((state) => {
    if (origin === undefined || state.delegations[origin.delegationId]?.accepted === undefined) {
      return 0;
    }
    return Object.values(state.milestones).filter(
      (milestone) => milestone.delegationId === origin.delegationId,
    ).length;
  });
  if (origin === undefined) return null;
  const how =
    origin.outcome === "done"
      ? "finished"
      : origin.outcome === "stopped"
        ? "was stopped"
        : "could not finish";
  return (
    <div className={styles.fromOffice}>
      {worker === undefined ? null : (
        <Avatar name={nameOf(worker)} colour={worker.colour} size={22} />
      )}
      <div className={styles.fromOfficeBody}>
        <div className={styles.fromOfficeHead}>
          {show === undefined || worker === undefined ? (
            <strong>{nameOf(worker) ?? "A worker"}</strong>
          ) : (
            <button type="button" className={styles.link} onClick={() => show(worker.id)}>
              {nameOf(worker)}
            </button>
          )}{" "}
          {how}
          {accepted === 0 ? null : (
            <span className={styles.accepted}>
              {", "}
              {accepted === 1 ? "its milestone met" : `all ${accepted} milestones met`}
            </span>
          )}
          <span className={styles.meta}>, sent to the lead</span>
        </div>
        {/* The head already says who finished; the text's first line says so for the lead. */}
        <Markdown text={origin.outcome === "done" ? item.text.replace(/^.*\n/, "") : item.text} />
      </div>
    </div>
  );
}

// One line, opened on request.
// The people it names, such as a lead's @maya-patel, show as they do in the user's own messages.
function AgentSaid({ text }: { text: string }) {
  const people = useKnownPeople();
  return (
    <MessageMenu text={text}>
      <div className={styles.text}>
        <Markdown text={text} renderText={(words) => <TaggedText text={words} tags={people} />} />
      </div>
    </MessageMenu>
  );
}

function FromOffice({ summary, text }: { summary: string; text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.group}>
      <button
        type="button"
        className={styles.row}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
        <span className={`${styles.rowTitle} ${styles.summary}`}>{summary}</span>
        <span className={styles.meta}>from Office Town</span>
      </button>
      {open ? (
        <div className={styles.text}>
          <Markdown text={text} />
        </div>
      ) : null}
    </div>
  );
}

function Reasoning({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.group}>
      <button
        type="button"
        className={styles.row}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Lightbulb size={14} aria-hidden />
        <span className={`${styles.rowTitle} ${styles.summary}`}>Thought</span>
        {open ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
      </button>
      {open ? (
        <div className={styles.text}>
          <Markdown text={text} />
        </div>
      ) : null}
    </div>
  );
}

export const ItemView = memo(function ItemView({ id, place }: { id: string; place: Place }) {
  const item = useItem(place.sessionId, id);
  switch (item?.kind) {
    case undefined:
      return null;
    case "action":
      return (
        <>
          <ActionRow action={item} place={place} />
          <ResultUnder action={item} place={place} />
        </>
      );
    case "request":
      return <RequestLine request={item} live={place.live} />;
    case "reasoning":
      return <Reasoning text={item.text} />;
    case "notice":
      return (
        <div className={`${styles.notice} ${item.tone === "error" ? styles.error : ""}`}>
          <CircleAlert size={14} aria-hidden />
          <span>
            {item.text}
            {item.detail === undefined ? null : `: ${item.detail}`}
          </span>
        </div>
      );
    case "message":
      if (item.origin?.kind === "brief") return <Brief item={item} sessionId={place.sessionId} />;
      if (item.origin?.kind === "result") return <Result item={item} />;
      if (item.origin?.kind === "notice" || item.origin?.kind === "interim") {
        return <FromOffice summary={item.origin.summary} text={item.text} />;
      }
      if (item.origin?.kind === "answer") {
        return <FromOffice summary="Your answer" text={item.text} />;
      }
      // The handover it carries on from opens under the line.
      if (item.origin?.kind === "handover") {
        return <FromOffice summary={CONTINUED_LINE} text={item.text} />;
      }
      if (item.role === "user") return <UserMessage item={item} place={place} />;
      return <AgentSaid text={item.text} />;
  }
});

interface ActionGroupProps {
  ids: string[];
  place: Place;
}

// The card of a result the action showed the user (M8).
function ResultUnder({ action, place }: { action: TraceAction; place: Place }) {
  if (action.shows === undefined || action.status !== "completed") return null;
  return (
    <div className={styles.result}>
      <ShownResult sessionId={place.sessionId} shows={action.shows} />
    </div>
  );
}

// Folds into one line once done; while it runs, every action shows.
export function ActionGroup({ ids, place }: ActionGroupProps) {
  const actions = useApp(
    useShallow((state) =>
      ids.flatMap((id) => {
        const item = state.traces[place.sessionId]?.items.get(id);
        return item?.kind === "action" ? [item] : [];
      }),
    ),
  );
  const done = actions.every((action) => action.status !== "running");
  const [open, setOpen] = useState<boolean>();
  if (actions.length === 1) {
    const [only] = actions;
    return only === undefined ? null : (
      <div className={styles.group}>
        <ActionRow action={only} place={place} />
        <ResultUnder action={only} place={place} />
      </div>
    );
  }
  const expanded = open ?? !done;
  const first = actions[0];
  const last = actions.at(-1);
  return (
    <div className={styles.group}>
      <button
        type="button"
        className={styles.row}
        aria-expanded={expanded}
        onClick={() => setOpen(!expanded)}
      >
        {expanded ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
        <span className={`${styles.rowTitle} ${styles.summary}`}>{describeActions(actions)}</span>
        {done && first !== undefined && last?.endedAt !== undefined ? (
          <span className={styles.meta}>{elapsed(first.startedAt, last.endedAt)}</span>
        ) : null}
      </button>
      {expanded ? (
        <div className={styles.nest}>
          {actions.map((action) => (
            <ActionRow key={action.id} action={action} place={place} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
