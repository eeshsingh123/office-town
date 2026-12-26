import { type AgentRecord, findNamed, type MessageOrigin } from "@office-town/contract";
import {
  Bot,
  ChevronDown,
  ChevronRight,
  CircleAlert,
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
} from "lucide-react";
import { memo, type ReactNode, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { nameOf } from "../../store/agent-names.ts";
import { useApp } from "../../store/app-store.ts";
import { useTraces } from "../../store/live.ts";
import { CONTINUED_LINE } from "../../trace/activity.ts";
import { describeActions, settledByLevel } from "../../trace/blocks.ts";
import { fileChanges } from "../../trace/file-changes.ts";
import { delegatedTo } from "../../trace/team-tools.ts";
import type { TraceAction, TraceItem, TraceMessage, TraceRequest } from "../../trace/trace.ts";
import { Avatar } from "../../ui/Avatar.tsx";
import { showWhole } from "../../ui/cut-off.ts";
import { elapsed } from "../../ui/format.ts";
import { Markdown, StreamedMarkdown } from "../../ui/Markdown.tsx";
import { MilestoneMark } from "../../ui/Marks.tsx";
import { Ticking } from "../../ui/Ticking.tsx";
import { SentFiles, useFileUses } from "../attachments/SentFiles.tsx";
import { MessageMenu } from "../chat/MessageMenu.tsx";
import { SentText } from "../chat/SentText.tsx";
import { PeopleMarkdown } from "../chat/Tags.tsx";
import { AppLogo } from "../connectors/AppLogo.tsx";
import { ShownResult } from "../outputs/OutputCards.tsx";
import { RequestCard } from "../requests/RequestCard.tsx";
import { requestSummary } from "../requests/summary.ts";
import { ChangeCount } from "../steps/FileDiff.tsx";
import { StepDetail } from "../steps/StepDetail.tsx";
import { useYourName, YouAvatar } from "../you/YouAvatar.tsx";
import { CheckList } from "./Milestones.tsx";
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

// A queued update has reached its worker once a turn of the worker's starts after it was sent.
function useUpdateTaken(action: TraceAction, sessionId: string): boolean {
  const workerSessions = useApp(
    useShallow((state) => {
      if (!action.queued) return [];
      const name = delegatedTo(action.input);
      const worker = findNamed(Object.values(state.agents), name);
      const taskId = state.sessions[sessionId]?.taskId;
      return (
        Object.values(state.sessions)
          .filter((session) => session.agentId === worker?.id && session.taskId === taskId)
          // One that ended before the update was sent cannot have read it.
          .filter((session) => session.endedAt === undefined || session.endedAt >= action.startedAt)
          .map((session) => session.id)
      );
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
  if (action.status === "completed") return null;
  if (action.status === "failed") return <span className={styles.failed}>Failed</span>;
  if (!live) return <span className={styles.meta}>Stopped</span>;
  return <LoaderCircle size={14} className={`${styles.running} spin`} aria-label="Running" />;
}

// "Edited build.py", with what it is about set apart from the verb.
function StepTitle({ action }: { action: TraceAction }) {
  const { words, status, title } = action;
  if (words === undefined) return title;
  const verb = status === "completed" ? words.done : words.now;
  return (
    <>
      {verb} {words.code ? <code className={styles.about}>{words.about}</code> : words.about}
    </>
  );
}

const editedLines = (action: TraceAction) =>
  action.status === "completed" && action.actionKind === "edit" ? fileChanges(action.input) : [];

// The lines put in and taken out by the edits of a step or a run.
function LineCount({ actions }: { actions: readonly TraceAction[] }) {
  const changes = actions.flatMap(editedLines);
  return (
    <ChangeCount
      added={changes.reduce((sum, change) => sum + change.added, 0)}
      removed={changes.reduce((sum, change) => sum + change.removed, 0)}
    />
  );
}

// A quicker step's time says nothing.
const LONG_STEP_MS = 5000;

function Took({ from, to }: { from: string; to: string | undefined }) {
  if (to === undefined || Date.parse(to) - Date.parse(from) < LONG_STEP_MS) return null;
  return <span className={styles.meta}>{elapsed(from, to)}</span>;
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
  const asks = useApp((state) =>
    action.requestIds.some((id) => {
      const item = state.traces[place.sessionId]?.items.get(id);
      return item?.kind === "request" && item.event.type === "question.requested";
    }),
  );
  // Its steps open in the side panel, so the trace keeps to the agent's own work.
  if (action.subAgent) return <SubAgentCard action={action} place={place} />;
  if (action.actionKind === "delegate") {
    return <Delegated action={action} live={place.live} taken={taken} />;
  }
  // The question says it all; the step that asked it adds nothing.
  if (asks) {
    return action.requestIds.map((id) => <ItemView key={id} id={id} place={place} />);
  }
  const running = action.status === "running" && place.live && !(action.queued && !taken);
  return (
    <div>
      <button
        type="button"
        className={styles.row}
        onMouseEnter={showWhole}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {action.app === undefined ? (
          <Icon size={14} aria-hidden />
        ) : (
          <AppLogo app={action.app} size="sm" />
        )}
        <span className={styles.rowTitle}>{<StepTitle action={action} />}</span>
        <LineCount actions={[action]} />
        {running ? (
          <Ticking since={action.startedAt} className={styles.meta} />
        ) : (
          <Took from={action.startedAt} to={action.endedAt} />
        )}
        <ActionStatus action={action} live={place.live} taken={taken} />
      </button>
      {open ? <StepDetail action={action} sessionId={place.sessionId} /> : null}
      {action.children.length === 0 && action.requestIds.length === 0 ? null : (
        <div className={styles.nest}>
          {action.children.map((id) => (
            <ItemView key={id} id={id} place={place} />
          ))}
          <Streaming place={place} parent={action.id} />
          {action.requestIds.map((id) => (
            <RequestUnder key={id} id={id} place={place} />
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
  return resolution.outcome === "answered" ? "Answered" : "Not answered";
}

const PROPOSAL_OUTCOMES = {
  approved: "Approved",
  revised: "Sent back with a note",
  declined: "Declined",
  cancelled: "Not answered",
};

// Each question with the answer picked, both in full, so the choice can be read back.
function AnsweredQuestion({ request }: { request: TraceRequest }) {
  const { event, resolution } = request;
  if (event.type !== "question.requested") return null;
  const answers = resolution !== undefined && "answers" in resolution ? resolution.answers : [];
  return (
    <dl className={styles.answered} id={request.id}>
      {event.payload.questions.map((question) => {
        const picked = answers?.find((answer) => answer.questionId === question.questionId);
        return (
          <div key={question.questionId}>
            <dt>{question.text}</dt>
            <dd>{picked === undefined ? "Not answered" : picked.selected.join(", ")}</dd>
          </div>
        );
      })}
    </dl>
  );
}

function RequestLine({ request, live }: { request: TraceRequest; live: boolean }) {
  if (settledByLevel(request)) return null;
  const resolved = resolutionText(request);
  if (resolved === undefined && live) return <RequestCard event={request.event} />;
  if (request.event.type === "question.requested") return <AnsweredQuestion request={request} />;
  return (
    <div className={styles.request} id={request.id}>
      <span className={styles.rowTitle}>{requestSummary(request.event)}</span>
      <span>{resolved ?? "Not answered"}</span>
    </div>
  );
}

// Under the step it was asked for, which already says what it was about.
function RequestUnder({ id, place }: { id: string; place: Place }) {
  const item = useItem(place.sessionId, id);
  if (item?.kind !== "request" || settledByLevel(item)) return null;
  const resolved = resolutionText(item);
  if (resolved === undefined) return <RequestLine request={item} live={place.live} />;
  return (
    <div className={styles.request} id={item.id}>
      {resolved}
    </div>
  );
}

// One line about a teammate, opened to read what was said: work handed over, or their report.
function Handed({
  agent,
  line,
  text,
  body,
  children,
  end,
}: {
  agent: AgentRecord | undefined;
  line: ReactNode;
  // Read as markdown once opened.
  text?: string;
  body?: ReactNode;
  // Beside the line while it is shut.
  children?: ReactNode;
  end?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const show = useMemberLinks();
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <div className={styles.handed} data-open={open}>
      <button
        type="button"
        className={styles.handedLine}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {agent === undefined ? null : (
          <Avatar name={nameOf(agent)} colour={agent.colour} size={22} />
        )}
        <span className={styles.handedWho}>{line}</span>
        <span className={styles.handedFirst}>{open ? "" : children}</span>
        {end}
        <Chevron size={14} aria-hidden />
      </button>
      {open ? (
        <div className={styles.handedBody}>
          {text === undefined ? body : <PeopleMarkdown text={text} />}
          {show === undefined || agent === undefined ? null : (
            <button type="button" className={styles.link} onClick={() => show(agent.id)}>
              Open {nameOf(agent)}'s activity
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}

function briefOf(input: unknown): { title?: string; brief: string } {
  const fields =
    input !== null && typeof input === "object" ? (input as Record<string, unknown>) : {};
  return {
    ...(typeof fields.title === "string" ? { title: fields.title } : {}),
    brief: typeof fields.brief === "string" ? fields.brief : "",
  };
}

function Delegated({
  action,
  live,
  taken,
}: {
  action: TraceAction;
  live: boolean;
  taken: boolean;
}) {
  const name = delegatedTo(action.input);
  const worker = useApp((state) => findNamed(Object.values(state.agents), name));
  const { title, brief } = briefOf(action.input);
  const who = <strong>{nameOf(worker) ?? name}</strong>;
  const failed = action.status === "failed";
  return (
    <Handed
      agent={worker}
      line={
        failed ? (
          <>Could not hand work to {who}</>
        ) : action.queued && !taken ? (
          <>Waiting for {who} to finish a step</>
        ) : (
          <>Gave {who} a part</>
        )
      }
      text={failed ? `${action.result ?? ""}\n\n${brief}` : brief}
      end={<ActionStatus action={action} live={live} taken={taken} />}
    >
      {title ?? firstWords(brief)}
    </Handed>
  );
}

function MessageFiles({ item, sessionId }: { item: TraceMessage; sessionId: string }) {
  return <SentFiles uses={useFileUses(sessionId, item.id)} />;
}

// The user's own words sit on the right in their own box, apart from the agent's.
function UserSaid({ text, children }: { text: string; children?: ReactNode }) {
  const name = useYourName();
  return (
    <div className={styles.user}>
      <div className={styles.userSaid}>
        <span className={styles.userName}>{name}</span>
        <MessageMenu text={text}>
          <div className={styles.userBubble}>
            <SentText text={text} />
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
  const from = item.origin?.kind === "brief" ? item.origin.from : undefined;
  const lead = useApp((state) => (from === undefined ? undefined : state.agents[from]));
  if (item.origin?.kind !== "brief") return null;
  const { summary } = item.origin;
  if (prompt === undefined) {
    return (
      <>
        <Handed
          agent={lead}
          line={<>{nameOf(lead) ?? "Office Town"} gave this part</>}
          text={item.text}
        >
          {summary}
        </Handed>
        <MessageFiles item={item} sessionId={sessionId} />
      </>
    );
  }
  return (
    <UserSaid text={prompt}>
      <MessageFiles item={item} sessionId={sessionId} />
    </UserSaid>
  );
}

// The first line that says something, without its markdown marks: "Done. My result:" only
// leads up to it.
function firstWords(text: string): string {
  const lines = text
    .split("\n")
    .map((line) => line.replaceAll(/[#*`>|]+/g, "").trim())
    .filter((line) => /[a-z0-9]/i.test(line));
  return lines.find((line) => line.length > 24 && !line.endsWith(":")) ?? lines[0] ?? "";
}

// A worker's report to its lead: one line, opened to read it.
function Result({ item }: { item: TraceMessage }) {
  const origin = item.origin?.kind === "result" ? item.origin : undefined;
  const worker = useApp((state) =>
    origin === undefined ? undefined : state.agents[origin.agentId],
  );
  if (origin === undefined) return null;
  const how =
    origin.outcome === "done"
      ? "finished"
      : origin.outcome === "stopped"
        ? "was stopped"
        : "could not finish";
  // The line already says who finished; the text's first line says so for the lead.
  const text = origin.outcome === "done" ? item.text.replace(/^.*\n/, "") : item.text;
  return (
    <Handed
      agent={worker}
      line={
        <>
          <strong>{nameOf(worker) ?? "A worker"}</strong> {how}
        </>
      }
      text={text}
    >
      {firstWords(text)}
    </Handed>
  );
}

const CHECK_ENDS = { reached: "Reached", back: "Sent back", undecided: "Not checked" } as const;
const CHECK_MARKS = { reached: "met", back: "bad", undecided: "todo" } as const;

// What the checker of a milestone found (D-95).
function Checked({ origin }: { origin: Extract<MessageOrigin, { kind: "check" }> }) {
  const checker = useApp((state) => state.agents[origin.checkerId]);
  return (
    <Handed
      agent={checker}
      line={
        <>
          <strong>{nameOf(checker) ?? "The checker"}</strong> tried
        </>
      }
      body={
        <>
          <strong>{origin.title}</strong>
          <CheckList checks={origin.checks} />
        </>
      }
      end={
        <span className={styles.checked} data-outcome={origin.outcome}>
          <MilestoneMark state={CHECK_MARKS[origin.outcome]} size={14} />
          {CHECK_ENDS[origin.outcome]}
        </span>
      }
    >
      {origin.title}
    </Handed>
  );
}

// A department's result for its piece of the chief's plan.
function PieceReport({ text, pieceId }: { text: string; pieceId: string }) {
  const piece = useApp((state) => state.pieces[pieceId]);
  const department = useApp((state) =>
    piece?.departmentId === undefined ? undefined : state.departments[piece.departmentId],
  );
  return (
    <Handed
      agent={undefined}
      line={
        <>
          <strong>{department?.name ?? "A department"}</strong> reported back
        </>
      }
      text={text}
    >
      {piece?.title}
    </Handed>
  );
}

function TeammateSaid({ text, from }: { text: string; from: string }) {
  const agent = useApp((state) => state.agents[from]);
  return (
    <Handed
      agent={agent}
      line={
        <>
          <strong>{nameOf(agent) ?? "A teammate"}</strong> wrote
        </>
      }
      text={text}
    >
      {firstWords(text)}
    </Handed>
  );
}

// The people it names, such as a lead's @maya-patel, show as they do in the user's own messages.
function AgentSaid({ text }: { text: string }) {
  return (
    <MessageMenu text={text}>
      <div className={styles.text}>
        <PeopleMarkdown text={text} />
      </div>
    </MessageMenu>
  );
}

// One line, opened on request.
function FromOffice({ summary, text }: { summary: string; text: string }) {
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <div className={styles.group}>
      <button
        type="button"
        className={styles.run}
        onMouseEnter={showWhole}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className={styles.runTitle}>{summary}</span>
        <Chevron size={14} aria-hidden />
      </button>
      {open ? (
        <div className={styles.text}>
          <Markdown text={text} />
        </div>
      ) : null}
    </div>
  );
}

// A thought is one quiet line among the steps of a run, opened to read it.
function Reasoning({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        className={styles.row}
        onMouseEnter={showWhole}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Lightbulb size={14} aria-hidden />
        <span className={`${styles.rowTitle} ${styles.quiet}`}>
          {open ? "Thought" : firstWords(text)}
        </span>
      </button>
      {open ? (
        <div className={styles.thought}>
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
      if (item.origin?.kind === "check") return <Checked origin={item.origin} />;
      if (item.origin?.kind === "piece") {
        return <PieceReport text={item.text} pieceId={item.origin.pieceId} />;
      }
      if (item.origin?.kind === "message") {
        return <TeammateSaid text={item.text} from={item.origin.from} />;
      }
      if (
        item.origin?.kind === "notice" ||
        item.origin?.kind === "interim" ||
        item.origin?.kind === "milestones"
      ) {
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

// The card of a result the action showed the user (M8).
function ResultUnder({ action, place }: { action: TraceAction; place: Place }) {
  if (action.shows === undefined || action.status !== "completed") return null;
  return (
    <div className={styles.result}>
      <ShownResult sessionId={place.sessionId} shows={action.shows} />
    </div>
  );
}

// A run of steps and the thoughts between them, as one line that opens. The step running now
// shows below it, in the one live line, so this line changes only when a step ends.
export function StepRun({ ids, alone, place }: { ids: string[]; alone: boolean; place: Place }) {
  const items = useApp(
    useShallow((state) =>
      ids.flatMap((id) => {
        const item = state.traces[place.sessionId]?.items.get(id);
        return item?.kind === "action" || item?.kind === "reasoning" ? [item] : [];
      }),
    ),
  );
  const [open, setOpen] = useState(false);
  const [only] = items;
  if (alone && only?.kind === "action") {
    return (
      <div className={styles.group}>
        <ActionRow action={only} place={place} />
        <ResultUnder action={only} place={place} />
      </div>
    );
  }
  const actions = items.filter((item) => item.kind === "action");
  const ended = actions.filter((action) => action.status !== "running" || !place.live);
  if (ended.length === 0 && actions.length > 0) return null;
  const first = ended[0];
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <div className={styles.group}>
      <button
        type="button"
        className={styles.run}
        onMouseEnter={showWhole}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className={styles.runTitle}>
          {ended.length === 0 ? "Thought" : describeActions(ended)}
        </span>
        <LineCount actions={ended} />
        {first === undefined ? null : <Took from={first.startedAt} to={ended.at(-1)?.endedAt} />}
        <Chevron size={14} aria-hidden />
      </button>
      {open ? (
        <div className={styles.nest}>
          {items.map((item) =>
            item.kind === "action" ? (
              <ActionRow key={item.id} action={item} place={place} />
            ) : (
              <Reasoning key={item.id} text={item.text} />
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}
