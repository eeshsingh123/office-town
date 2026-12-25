import type {
  ActionKind,
  MessageOrigin,
  Overflow,
  PlanStep,
  SentAttachment,
  SessionEvent,
  SubAgentSupport,
  TokenUsage,
  UserRequestEvent,
} from "@office-town/contract";
import { PROGRESS_NUDGE, queuedDelegation, teamToolServer } from "@office-town/contract";
import type { StreamedEvent } from "../api/event-stream.ts";
import { type StepWords, stepWords } from "./step-words.ts";
import {
  appAction,
  bareToolAction,
  isToolLookup,
  queuedTitle,
  type ShownInput,
  shownInput,
  teamToolAction,
} from "./team-tools.ts";

export interface TraceAction {
  kind: "action";
  id: string;
  actionKind: ActionKind;
  title: string;
  // Its own words where its input gives them; `title` is then the same as one line.
  words?: StepWords;
  input: unknown;
  locations?: string[];
  status: "running" | "completed" | "failed";
  output?: string;
  result?: string;
  overflow?: Overflow;
  // The full result is read back by this sequence.
  resultSequence?: number;
  planStepId?: string;
  // The connector it used, by slug or, through the hub, as the agent named it.
  app?: string;
  // What it showed the user with show_result, as the agent named it (M8).
  shows?: ShownInput;
  // A delegate to a busy worker, which reads it when its current tool ends.
  queued?: true;
  // A sub-agent the agent's own CLI started, not a team tool.
  subAgent?: true;
  startedAt: string;
  endedAt?: string;
  // In order.
  children: string[];
  requestIds: string[];
}

export interface TraceMessage {
  kind: "message";
  id: string;
  role: "user" | "assistant";
  text: string;
  at: string;
  // Set when the core sent it in the user's place.
  origin?: MessageOrigin;
  attachments?: SentAttachment[];
  // Not read by the agent yet: its current step is still at work, or it stopped first (D-134).
  unread?: true;
}

interface TraceReasoning {
  kind: "reasoning";
  id: string;
  text: string;
}

interface TraceNotice {
  kind: "notice";
  id: string;
  tone: "quiet" | "error";
  text: string;
  detail?: string;
}

type Resolution = Extract<
  SessionEvent,
  { type: "permission.resolved" | "question.resolved" }
>["payload"];

export interface TraceRequest {
  kind: "request";
  id: string;
  event: UserRequestEvent;
  resolution?: Resolution;
}

export type TraceItem = TraceAction | TraceMessage | TraceReasoning | TraceNotice | TraceRequest;

export interface TokenTotals {
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
}

export interface Trace {
  sessionId: string;
  // Anything at or before it is a repeat.
  position: number;
  // In the order each item first appeared.
  items: Map<string, TraceItem>;
  // Top-level only; nested items hang off their action.
  order: string[];
  plan: PlanStep[];
  // Top-level actions since the agent last touched its plan.
  actionsSincePlan: number;
  // Its thinking is coming in; the text is in its LiveText.
  thinking: boolean;
  turnOpen: boolean;
  turnStartedAt?: string;
  // The latest stored event; `latestNews` adds the fragments since.
  lastEventAt?: string;
  // The model has shown something in this turn.
  answered: boolean;
  lastTurn?: "completed" | "interrupted" | "failed";
  usage: TokenTotals;
  model?: string;
  // What its provider's release shares of its sub-agents.
  subAgents?: SubAgentSupport;
  ended?: Extract<SessionEvent, { type: "session.ended" }>["payload"];
  // Every user message in order, so a waiting count names the last ones.
  userMessageIds: string[];
}

export function emptyTrace(sessionId: string): Trace {
  return {
    sessionId,
    position: 0,
    items: new Map(),
    order: [],
    plan: [],
    actionsSincePlan: 0,
    thinking: false,
    turnOpen: false,
    answered: false,
    userMessageIds: [],
    usage: { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0 },
  };
}

// What the core streams and never stores, kept apart from the trace so a fragment redraws only
// the views that show the text.
export interface LiveText {
  // By action id ("" for the agent itself).
  streaming: Record<string, string>;
  // Its thinking as it comes, until the whole text arrives.
  thinking?: string;
  // Set by a fragment and cleared by the next stored event.
  lastEventAt?: string;
}

export const noLiveText: LiveText = Object.freeze({ streaming: Object.freeze({}) });

// Any news at all, for a turn that has gone quiet (D-120).
export const latestNews = (trace: Trace, live: LiveText | undefined): string | undefined =>
  live?.lastEventAt ?? trace.lastEventAt;

export const requestKey = (requestId: string) => `request:${requestId}`;

const STREAMED = new Set<SessionEvent["type"]>([
  "message.delta",
  "reasoning.delta",
  "context.measured",
]);

export interface Applied {
  trace: Trace;
  live: LiveText;
}

// Changed items are replaced, so a view of an unchanged item can skip drawing it. A streamed
// fragment changes the trace only when it is the first to show the model at work.
export function applyEvents(
  trace: Trace,
  live: LiveText,
  events: readonly StreamedEvent[],
): Applied {
  let next = trace;
  let text = live;
  const own = () => {
    if (next === trace) next = copyTrace(trace);
    return next;
  };
  for (const { position, event } of events) {
    if (position !== undefined) {
      if (position <= next.position) continue;
      own().position = position;
    }
    if (STREAMED.has(event.type)) {
      text = streamIn(text, event);
      if (startsWork(next, event)) {
        own().answered = true;
        if (event.type === "reasoning.delta" && event.payload.parentActionId === undefined) {
          next.thinking = true;
        }
      }
      continue;
    }
    own().lastEventAt = event.timestamp;
    text = clearText(text, event);
    apply(next, event);
  }
  return { trace: next, live: text };
}

const copyTrace = (trace: Trace): Trace => ({
  ...trace,
  items: new Map(trace.items),
  order: [...trace.order],
  userMessageIds: [...trace.userMessageIds],
});

function startsWork(trace: Trace, event: SessionEvent): boolean {
  if (event.type === "message.delta") return !trace.answered;
  if (event.type !== "reasoning.delta") return false;
  return !trace.answered || (event.payload.parentActionId === undefined && !trace.thinking);
}

// A sub-agent's thinking stays inside its action.
function streamIn(live: LiveText, event: SessionEvent): LiveText {
  const latest = { ...live, lastEventAt: event.timestamp };
  if (event.type === "message.delta") {
    const key = event.payload.parentActionId ?? "";
    const streaming = {
      ...live.streaming,
      [key]: (live.streaming[key] ?? "") + event.payload.text,
    };
    return { ...latest, streaming };
  }
  if (event.type === "reasoning.delta" && event.payload.parentActionId === undefined) {
    return { ...latest, thinking: (live.thinking ?? "") + event.payload.text };
  }
  return latest;
}

// The stored events that end streamed text, beside `apply` so the two keep the same rules.
function clearText(live: LiveText, event: SessionEvent): LiveText {
  let next = live;
  if (next.lastEventAt !== undefined) {
    const { lastEventAt: _, ...rest } = next;
    next = rest;
  }
  switch (event.type) {
    case "session.ended":
      return Object.keys(next.streaming).length === 0 && next.thinking === undefined
        ? next
        : noLiveText;
    case "turn.ended":
    case "reasoning": {
      if (next.thinking === undefined) return next;
      const { thinking: _, ...rest } = next;
      return rest;
    }
    case "message": {
      const key = event.payload.parentActionId ?? "";
      if (!(key in next.streaming)) return next;
      const { [key]: _, ...streaming } = next.streaming;
      return { ...next, streaming };
    }
    default:
      return next;
  }
}

function place(trace: Trace, id: string, parentActionId: string | undefined): void {
  const parent = parentActionId === undefined ? undefined : trace.items.get(parentActionId);
  if (parent?.kind === "action") {
    trace.items.set(parent.id, { ...parent, children: [...parent.children, id] });
  } else {
    trace.order.push(id);
  }
}

function updateAction(trace: Trace, id: string, change: (action: TraceAction) => TraceAction) {
  const action = trace.items.get(id);
  if (action?.kind === "action") trace.items.set(id, change(action));
}

function addUsage(trace: Trace, usage: TokenUsage): void {
  trace.usage = {
    inputTokens: trace.usage.inputTokens + usage.inputTokens,
    outputTokens: trace.usage.outputTokens + usage.outputTokens,
    cachedInputTokens: trace.usage.cachedInputTokens + (usage.cachedInputTokens ?? 0),
  };
}

function markUnread(trace: Trace, count: number): void {
  const unread = new Set(count === 0 ? [] : trace.userMessageIds.slice(-count));
  for (const id of trace.userMessageIds) {
    const item = trace.items.get(id);
    if (item?.kind !== "message" || (item.unread === true) === unread.has(id)) continue;
    const { unread: _, ...rest } = item;
    trace.items.set(id, unread.has(id) ? { ...rest, unread: true } : rest);
  }
}

function apply(trace: Trace, event: SessionEvent): void {
  switch (event.type) {
    case "session.started":
      if (event.payload.model !== undefined) trace.model = event.payload.model;
      if (event.payload.subAgents !== undefined) trace.subAgents = event.payload.subAgents;
      return;
    case "session.ended":
      trace.ended = event.payload;
      trace.turnOpen = false;
      trace.thinking = false;
      return;
    case "turn.started":
      trace.turnOpen = true;
      trace.turnStartedAt = event.timestamp;
      trace.answered = false;
      return;
    case "turn.ended": {
      const { outcome, usage } = event.payload;
      trace.turnOpen = false;
      trace.lastTurn = outcome;
      trace.thinking = false;
      if (usage !== undefined) addUsage(trace, usage);
      if (outcome !== "completed") {
        const text = outcome === "interrupted" ? "Reply interrupted" : "Reply failed";
        trace.items.set(event.id, { kind: "notice", id: event.id, tone: "quiet", text });
        trace.order.push(event.id);
      }
      return;
    }
    // Tokens the turns left out, added by the core once the session ended.
    case "usage.recounted":
      addUsage(trace, event.payload.usage);
      return;
    case "message.waiting":
      markUnread(trace, event.payload.count);
      return;
    case "message": {
      const { role, text, parentActionId, origin, attachments } = event.payload;
      if (role === "user") trace.userMessageIds.push(event.id);
      if (role === "assistant") trace.answered = true;
      if (text.trim() === "") return;
      trace.items.set(event.id, {
        kind: "message",
        id: event.id,
        role,
        text: origin === undefined ? text : text.replace(PROGRESS_NUDGE, ""),
        at: event.timestamp,
        ...(origin === undefined ? {} : { origin }),
        ...(attachments === undefined ? {} : { attachments }),
      });
      place(trace, event.id, parentActionId);
      return;
    }
    case "reasoning": {
      const { text, parentActionId } = event.payload;
      trace.answered = true;
      trace.thinking = false;
      if (text.trim() === "") return;
      trace.items.set(event.id, { kind: "reasoning", id: event.id, text });
      place(trace, event.id, parentActionId);
      return;
    }
    case "plan.updated":
      trace.plan = event.payload.steps;
      trace.actionsSincePlan = 0;
      return;
    case "action.started": {
      const { actionId, kind, title, input, locations, parentActionId, planStepId, tool } =
        event.payload;
      const shows =
        tool?.server === teamToolServer && tool.name === "show_result"
          ? shownInput(input)
          : undefined;
      const app = tool === undefined ? undefined : appAction(tool, input);
      const words =
        tool === undefined && kind !== "delegate" && !isToolLookup(title)
          ? stepWords(kind, input, locations)
          : undefined;
      const team =
        tool?.server === teamToolServer
          ? teamToolAction(tool.name, input)
          : tool === undefined && words === undefined
            ? bareToolAction(title, input)
            : undefined;
      trace.answered = true;
      trace.items.set(actionId, {
        kind: "action",
        id: actionId,
        actionKind: team?.kind ?? kind,
        title:
          team?.title ??
          app?.title ??
          (words !== undefined
            ? `${words.now} ${words.about}`
            : isToolLookup(title)
              ? "Looked up its tools"
              : title),
        ...(words === undefined ? {} : { words }),
        ...(app === undefined || app.app === "" ? {} : { app: app.app }),
        ...(shows === undefined ? {} : { shows }),
        ...(kind === "delegate" && tool?.server !== teamToolServer ? { subAgent: true } : {}),
        input,
        status: "running",
        startedAt: event.timestamp,
        children: [],
        requestIds: [],
        ...(locations === undefined ? {} : { locations }),
        ...(planStepId === undefined ? {} : { planStepId }),
      });
      place(trace, actionId, parentActionId);
      if (parentActionId === undefined) trace.actionsSincePlan += 1;
      return;
    }
    case "action.updated": {
      const { title, output, overflow } = event.payload;
      updateAction(trace, event.payload.actionId, (action) => ({
        ...action,
        ...(title === undefined || action.words !== undefined ? {} : { title }),
        ...(output === undefined ? {} : { output }),
        ...(overflow === undefined ? {} : { overflow }),
      }));
      return;
    }
    case "action.ended": {
      const { outcome, result, overflow } = event.payload;
      updateAction(trace, event.payload.actionId, ({ overflow: _, ...action }) => ({
        ...action,
        status: outcome,
        result,
        ...(action.words === undefined || outcome === "failed"
          ? {}
          : { title: `${action.words.done} ${action.words.about}` }),
        endedAt: event.timestamp,
        ...(overflow === undefined ? {} : { overflow, resultSequence: event.sequence }),
        ...(action.actionKind === "delegate" && result.startsWith(queuedDelegation)
          ? { queued: true, title: queuedTitle(action.input) }
          : {}),
      }));
      return;
    }
    case "permission.requested":
    case "question.requested": {
      const { requestId, actionId } = event.payload;
      const id = requestKey(requestId);
      trace.items.set(id, { kind: "request", id, event });
      const action = actionId === undefined ? undefined : trace.items.get(actionId);
      if (action?.kind === "action") {
        trace.items.set(action.id, { ...action, requestIds: [...action.requestIds, id] });
      } else {
        trace.order.push(id);
      }
      return;
    }
    case "permission.resolved":
    case "question.resolved": {
      const id = requestKey(event.payload.requestId);
      const request = trace.items.get(id);
      if (request?.kind === "request")
        trace.items.set(id, { ...request, resolution: event.payload });
      return;
    }
    // The core keeps each harness's latest limits for the whole app.
    case "limits.updated":
      return;
    case "error": {
      const { message, detail, fatal } = event.payload;
      trace.items.set(event.id, {
        kind: "notice",
        id: event.id,
        tone: fatal ? "error" : "quiet",
        text: message,
        ...(detail === undefined ? {} : { detail }),
      });
      trace.order.push(event.id);
      return;
    }
  }
}
