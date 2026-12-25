import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import type {
  AgentCommand,
  AgentRecord,
  AnsweredBy,
  Attachment,
  Autonomy,
  MessageOrigin,
  PermissionMode,
  SessionCommand,
  SessionEvent,
  SessionEventBody,
  SessionOptions,
  SessionRecord,
  StoppedBy,
} from "@office-town/contract";
import {
  createSession as createHarnessSession,
  type LaunchExtras,
  type Session,
  SessionStateError,
  type ToolServer,
} from "@office-town/harness";
import {
  atLimit,
  type ChosenAccount,
  chooseAccount,
  handover,
  handoverToApp,
  sessionAccountId,
} from "../accounts/accounts.ts";
import { forPrompt, hasAccess, requirePictures, withAccess } from "../attachments/attachments.ts";
import { conversationLost, conversationOf, unreadMessages } from "../store/session-events.ts";
import {
  type NewSession,
  RecordNotFoundError,
  type Store,
  type StoredEvent,
} from "../store/store.ts";
import { requireSessionFolders } from "../task-folders.ts";

export type HarnessSessionFactory = (options: SessionOptions, extras: LaunchExtras) => Session;

// One token per session, so a tool call names its agent.
export interface ToolAccess {
  // `bind` names the session once it exists, before it starts.
  grant(connectorIds: readonly string[]): { servers: ToolServer[]; bind(sessionId: string): void };
  revoke(sessionId: string): void;
}

type CoreRequest = Extract<
  SessionEventBody,
  {
    type:
      | "permission.requested"
      | "question.requested"
      | "proposal.requested"
      | "plan.requested"
      | "checklist.requested";
  }
>;
type AnswerCommand = Extract<AgentCommand, { requestId: string }>;

// What a request of the core's own comes to once answered.
interface CoreAnswer {
  resolution: Extract<
    SessionEventBody,
    {
      type:
        | "permission.resolved"
        | "question.resolved"
        | "proposal.resolved"
        | "plan.resolved"
        | "checklist.resolved";
    }
  >;
  // Runs once the resolution is recorded.
  afterwards?: () => Promise<void>;
}

// Throws an AnswerError if the answer does not fit the request.
export type CoreRequestHandler = (command: AnswerCommand) => CoreAnswer;

export class AnswerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AnswerError";
  }
}

export interface PublishedEvent {
  position?: number;
  event: SessionEvent;
}

type RegistryListener = (published: PublishedEvent) => void;

// A message with an origin was sent by the core in the user's place.
export interface Message {
  text: string;
  origin?: MessageOrigin;
  // Given read-only to the session before the message reaches it (D-64).
  attachments?: Attachment[];
  // Library items, listed as reference at the start of a conversation.
  reference?: Attachment[];
}

const filesOf = ({ attachments = [], reference = [] }: Message) => [...attachments, ...reference];

export interface Launch {
  taskId: string;
  agentId: string;
  options: SessionOptions;
  message: Message;
}

type SessionEndedEvent = Extract<SessionEvent, { type: "session.ended" }>;

export class SessionNotRunningError extends Error {
  constructor() {
    super("This agent has stopped.");
    this.name = "SessionNotRunningError";
  }
}

export class SessionNotResumableError extends Error {
  constructor(reason: string) {
    super(`This agent's work can't be continued: ${reason}`);
    this.name = "SessionNotResumableError";
  }
}

// Its AI app no longer has the conversation, so only a new one can go on (see team/start-over.ts).
export class ConversationLostError extends SessionNotResumableError {
  constructor() {
    super("its AI app no longer has the conversation. Send it a message to start a new one.");
    this.name = "ConversationLostError";
  }
}

interface LiveSession {
  session: Session;
  stopListening: () => void;
  lastSequence: number;
  recorded: boolean;
  // One conversation must never run in two sessions at once.
  conversation: string | undefined;
  // Set until the first message is sent, so a later one never overtakes it.
  firstMessage: Promise<void> | undefined;
  stopping: boolean;
  // Set by a lead's stop, and written onto the session's end.
  stoppedBy: StoppedBy | undefined;
  // Settles when the open turn ends; none between turns.
  turn: PromiseWithResolvers<void> | undefined;
  ended: PromiseWithResolvers<void>;
  readOnly: boolean;
}

const INTERRUPT_GRACE_MS = 5_000;

// A lead's stop shows on the worker's end, so "stopped" is not read as the user's doing.
function stamped(live: LiveSession, event: SessionEvent): SessionEvent {
  if (event.type !== "session.ended" || live.stoppedBy === undefined) return event;
  if (event.payload.reason !== "stopped") return event;
  return { ...event, payload: { ...event.payload, stoppedBy: live.stoppedBy } };
}

const NOT_RECORDED =
  "This agent's work could not be saved, so the agent was stopped. " +
  "Nothing it does from here on is in its history.";
const NOT_STOPPED = "The agent could not be stopped either, so it may still be running.";

const askedKey = (sessionId: string, requestId: string) => `${sessionId}/${requestId}`;

// What the agent never read before it stopped goes first in its next conversation (D-134).
function withUnread(store: Store, session: SessionRecord, message: Message): Message {
  const unread = unreadMessages(store, session);
  if (unread.length === 0) return message;
  const texts = unread.map(({ text, attachments = [] }) =>
    [text, ...attachments.map((file) => `(Attached: ${file.name} at ${file.path})`)].join("\n"),
  );
  // With no conversation yet, the first of them is the task itself.
  if (conversationOf(session) === undefined) {
    const origin = unread[0]?.origin ?? message.origin;
    return {
      ...message,
      text: [...texts, message.text].join("\n\n"),
      ...(origin === undefined ? {} : { origin }),
    };
  }
  const intro = "Sent to you before you stopped, not read yet:";
  return { ...message, text: [intro, ...texts, "---", message.text].join("\n\n") };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type PermissionRequest = Extract<SessionEvent, { type: "permission.requested" }>;

// The model is asked about only for an image, so a plain message reaches the agent at once.
const hasImage = (attachments: readonly Attachment[] = []) =>
  attachments.some((attachment) => attachment.kind === "image");

// "Always allow" an edit opens every folder for the rest of the session, a read-only one too.
function withoutAllowAlways(event: SessionEvent): SessionEvent {
  if (event.type !== "permission.requested") return event;
  const options = event.payload.options.filter((option) => option.kind !== "allow_always");
  if (options.length === 0) return event;
  return { ...event, payload: { ...event.payload, options } };
}

export type Guard = (
  session: SessionRecord,
  request: PermissionRequest["payload"],
) => Autonomy | undefined;

// An app's own permission on one of its calls; without a verdict the user answers (D-68).
// `by`: an automation's own allowance for the app let it through (D-129), else the app's setting.
export type AppVerdict = { allow: true; by?: "automation_app" } | { allow: false; reason: string };
type AppGuard = (
  session: SessionRecord,
  request: PermissionRequest["payload"],
) => AppVerdict | undefined;

interface RegistryOptions {
  createSession?: HarnessSessionFactory;
  tools?: ToolAccess;
  guard?: Guard;
  // Decides a call to an app the harness connects itself, whatever the level.
  appGuard?: AppGuard;
  // Read at each start, so a resume follows a level changed since.
  permissionModeOf?: (agentId: string) => PermissionMode;
  // Whether the session's model can see an image sent inline.
  seesImages?: (options: SessionOptions) => Promise<boolean>;
  // Written files describing the images, for a model that cannot see them; none if it fails.
  describeImages?: (images: readonly Attachment[], harness: string) => Promise<Attachment[]>;
  // The Library items an agent gets in a task (D-64).
  referenceOf?: (taskId: string, agentId: string) => Attachment[];
  // The apps a new conversation gets on its login, and the lines that tell the agent (D-68).
  appsOf?: (agentId: string, options: SessionOptions) => Apps;
}

export interface Apps {
  connectorIds: string[];
  // Undefined where the provider has no apps of its own to allow or keep out.
  vendorApps?: string[];
  brief?: string;
}

// A model or effort changed since the conversation began applies from its next start. Another AI
// app cannot continue the conversation, so it keeps the one it runs on.
function withAgentsModel(options: SessionOptions, agent: AgentRecord | undefined): SessionOptions {
  if (agent === undefined || agent.settings.harness !== options.harness) return options;
  const { model, effort } = agent.settings;
  return {
    ...withoutModel(options),
    ...(model === undefined ? {} : { model }),
    ...(effort === undefined ? {} : { effort }),
  };
}

function withoutModel(options: SessionOptions): Omit<SessionOptions, "model" | "effort"> {
  const { model: _, effort: __, ...rest } = options;
  return rest;
}

export class SessionRegistry {
  readonly #store: Store;
  readonly #createSession: HarnessSessionFactory;
  readonly #tools: ToolAccess | undefined;
  readonly #guard: Guard | undefined;
  readonly #appGuard: AppGuard | undefined;
  readonly #permissionModeOf: ((agentId: string) => PermissionMode) | undefined;
  readonly #seesImages: (options: SessionOptions) => Promise<boolean>;
  readonly #describeImages: (
    images: readonly Attachment[],
    harness: string,
  ) => Promise<Attachment[]>;
  readonly #referenceOf: (taskId: string, agentId: string) => Attachment[];
  readonly #appsOf: (agentId: string, options: SessionOptions) => Apps;
  readonly #live = new Map<string, LiveSession>();
  readonly #listeners = new Set<RegistryListener>();
  // By session and request id.
  readonly #asked = new Map<string, CoreRequestHandler>();
  readonly #outbox: PublishedEvent[] = [];
  // Messages for an agent that is handing over, kept for the session that carries on (D-94).
  readonly #held = new Map<string, Message[]>();
  #publishing = false;

  constructor(
    store: Store,
    {
      createSession = createHarnessSession,
      tools,
      guard,
      appGuard,
      permissionModeOf,
      seesImages = async () => false,
      describeImages = async () => [],
      referenceOf = () => [],
      appsOf = () => ({ connectorIds: [], vendorApps: [] }),
    }: RegistryOptions = {},
  ) {
    this.#store = store;
    this.#createSession = createSession;
    this.#tools = tools;
    this.#guard = guard;
    this.#appGuard = appGuard;
    this.#permissionModeOf = permissionModeOf;
    this.#seesImages = seesImages;
    this.#describeImages = describeImages;
    this.#referenceOf = referenceOf;
    this.#appsOf = appsOf;
    store.markInterrupted();
  }

  subscribe(listener: RegistryListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  async start({ taskId, agentId, options: given, message: sent }: Launch): Promise<SessionRecord> {
    requirePictures(sent.attachments);
    const { message, apps } = this.#firstMessage(taskId, agentId, sent, given);
    const options = withAccess({ ...given, ...apps }, filesOf(message));
    const session = this.#launch(options);
    return this.#run(session, { id: session.id, taskId, agentId, options }, message);
  }

  // A new conversation starts with the Library items, except those the user attached anyway,
  // and its fixed list of connectors, which a resume keeps so the tool list never changes.
  #firstMessage(taskId: string, agentId: string, message: Message, options: SessionOptions) {
    const attached = new Set(message.attachments?.map((attachment) => attachment.id));
    const reference = this.#referenceOf(taskId, agentId).filter(
      (attachment) => !attached.has(attachment.id),
    );
    const { connectorIds, vendorApps, brief } = this.#appsOf(agentId, options);
    const apps = {
      ...(connectorIds.length === 0 ? {} : { connectorIds }),
      ...(vendorApps === undefined ? {} : { vendorApps }),
    };
    const withReference = reference.length === 0 ? message : { ...message, reference };
    if (brief === undefined) return { message: withReference, apps };
    const text =
      message.origin === undefined
        ? `Your task:
${message.text}`
        : message.text;
    return {
      message: {
        ...withReference,
        text: `${brief}

${text}`,
        origin: message.origin ?? {
          kind: "brief" as const,
          summary: "The apps it can use, then the task",
        },
      },
      apps,
    };
  }

  async resume(sessionId: string, given: Message): Promise<SessionRecord> {
    const earlier = this.#store.getSession(sessionId);
    if (earlier === undefined) throw new RecordNotFoundError("session");
    const conversation = conversationOf(earlier);
    if (this.#atWork(earlier, conversation)) {
      throw new SessionNotResumableError("it is already working.");
    }
    requirePictures(given.attachments);
    const message = withUnread(this.#store, earlier, given);
    requireSessionFolders(this.#store, earlier.options, true);
    const permissionMode =
      this.#permissionModeOf?.(earlier.agentId) ?? earlier.options.permissionMode;
    const app = this.#movedApp(earlier);
    const account = app === undefined ? this.#movedAccount(earlier) : undefined;
    if (app !== undefined || account !== undefined) {
      // A conversation stays with its CLI and its login, so either move starts a new one (D-61).
      const {
        resumeSessionId: _,
        accountId: __,
        accountFolder: ___,
        connectorIds: ____,
        vendorApps: _____,
        ...rest
      } = earlier.options;
      const next = app === undefined ? { ...rest, ...account } : { ...withoutModel(rest), ...app };
      const { message: fresh, apps } = this.#firstMessage(
        earlier.taskId,
        earlier.agentId,
        message,
        next,
      );
      const options = withAccess({ ...next, permissionMode, ...apps }, filesOf(fresh));
      const session = this.#launch(options);
      const record = { id: session.id, taskId: earlier.taskId, agentId: earlier.agentId, options };
      return this.#run(
        session,
        record,
        app === undefined
          ? { ...fresh, text: handover(this.#store.lastMessage(sessionId), message.text) }
          : {
              ...fresh,
              text: handoverToApp(this.#store, earlier, message.text),
              origin: { kind: "brief", summary: "Moved to another provider" },
            },
      );
    }
    if (conversationLost(this.#store, earlier)) throw new ConversationLostError();
    // A session that ended before its first turn did keeps the size it was resumed at.
    const size = this.#store.contextTokens(sessionId) ?? earlier.options.resumedContextTokens;
    const options = withAccess(
      {
        ...withAgentsModel(earlier.options, this.#store.getAgent(earlier.agentId)),
        permissionMode,
        // Without one, the agent never got going, so its task starts a first conversation.
        ...(conversation === undefined ? {} : { resumeSessionId: conversation }),
        ...(size === undefined ? {} : { resumedContextTokens: size }),
      },
      message.attachments ?? [],
    );
    const session = this.#launch(options);
    const record = {
      id: session.id,
      taskId: earlier.taskId,
      agentId: earlier.agentId,
      options,
      resumedFrom: sessionId,
    };
    return this.#run(session, record, message);
  }

  // In the same conversation, or in a later attempt at a task that has none yet.
  #atWork({ taskId, agentId }: SessionRecord, conversation: string | undefined): boolean {
    if (conversation !== undefined) {
      return [...this.#live.values()].some((live) => live.conversation === conversation);
    }
    return this.#store
      .listSessions(taskId)
      .some((session) => session.agentId === agentId && this.#live.has(session.id));
  }

  // The AI app the user moved the agent to since. It stays on its machine, where its folders are.
  #movedApp({ agentId, options }: SessionRecord) {
    const agent = this.#store.getAgent(agentId);
    if (agent === undefined || agent.settings.harness === options.harness) return undefined;
    const { harness, model, effort } = agent.settings;
    const { environment } = options;
    return {
      harness,
      ...(model === undefined ? {} : { model }),
      ...(effort === undefined ? {} : { effort }),
      ...chooseAccount(this.#store, { ...agent.settings, environment }),
    };
  }

  // Another account for the agent, once the one its conversation is on has run out.
  #movedAccount(earlier: SessionRecord): ChosenAccount | undefined {
    const from = sessionAccountId(earlier.options);
    const agent = this.#store.getAgent(earlier.agentId);
    if (agent === undefined || !atLimit(this.#store, from)) return undefined;
    const next = chooseAccount(this.#store, agent.settings);
    return next.accountId === from ? undefined : next;
  }

  // `by`: who answered when not the user at the computer, such as an automation on Auto (D-126),
  // so the trace says so.
  async send(sessionId: string, command: AgentCommand, by?: AnsweredBy): Promise<void> {
    const live = this.#running(sessionId);
    const key = "requestId" in command ? askedKey(sessionId, command.requestId) : undefined;
    const handler = key === undefined ? undefined : this.#asked.get(key);
    if (handler !== undefined && key !== undefined && "requestId" in command) {
      const answer = handler(command);
      this.#asked.delete(key);
      const { resolution } = answer;
      live.session.report(
        by !== undefined && resolution.type !== "checklist.resolved"
          ? ({
              ...resolution,
              payload: { ...resolution.payload, answeredBy: by },
            } as typeof resolution)
          : resolution,
      );
      await answer.afterwards?.();
      return;
    }
    if (
      command.type === "answerProposal" ||
      command.type === "answerPlan" ||
      command.type === "answerChecklist" ||
      command.type === "answerRetry"
    ) {
      throw new AnswerError(`No proposal "${command.requestId}" is waiting.`);
    }
    if (command.type === "answerPermission") {
      if (live.readOnly) this.#requireOffered(sessionId, command.requestId, command.optionId);
      await live.session.send({ ...command, answeredBy: by ?? "user" });
      return;
    }
    await live.session.send(
      command.type === "answerQuestion" && by !== undefined
        ? { ...command, answeredBy: by }
        : command,
    );
  }

  // Read-only sessions are never offered "allow always"; refuse any option not offered.
  #requireOffered(sessionId: string, requestId: string, optionId: string): void {
    const request = this.#store
      .listPendingRequests()
      .requests.find(
        ({ event }) =>
          event.sessionId === sessionId &&
          event.type === "permission.requested" &&
          event.payload.requestId === requestId,
      )?.event;
    const offered =
      request?.type === "permission.requested" &&
      request.payload.options.some((option) => option.optionId === optionId);
    if (!offered) throw new AnswerError(`Request "${requestId}" offers no option "${optionId}".`);
  }

  // An agent that has ended cannot take it; the caller may resume it.
  async tell(sessionId: string, message: Message): Promise<void> {
    const live = this.#running(sessionId);
    requirePictures(message.attachments);
    const held = this.#held.get(sessionId);
    if (held !== undefined) {
      held.push(message);
      return;
    }
    // Storing the prompt before returning means the caller's next write never finds the lead idle.
    if (live.firstMessage !== undefined) await live.firstMessage;
    if (live.stopping) {
      await live.ended.promise;
      throw new SessionNotRunningError();
    }
    const stored = this.#store.getSession(sessionId);
    if (stored === undefined) throw new RecordNotFoundError("session");
    const attachments = message.attachments ?? [];
    // The harness was started without these folders; the policy and a later resume read them here.
    const record = hasAccess(stored.options, attachments)
      ? stored
      : this.#store.updateSessionOptions(sessionId, withAccess(stored.options, attachments));
    if (attachments.length > 0) live.readOnly = true;
    const { given, sees } = hasImage(attachments)
      ? await this.#withSight(record, message)
      : { given: message, sees: false };
    await this.#running(sessionId).session.send(this.#prompt(record, given, sees));
  }

  // From now on what is told to the session waits, so nothing reaches a conversation about to end.
  hold(sessionId: string): void {
    this.#running(sessionId);
    if (!this.#held.has(sessionId)) this.#held.set(sessionId, []);
  }

  // What waited goes to the session that carries on, or back to this one when none does.
  async release(sessionId: string, to = sessionId): Promise<void> {
    const held = this.#held.get(sessionId) ?? [];
    this.#held.delete(sessionId);
    // Stopped meanwhile: its work ended, so nothing more goes to it.
    if (!this.#live.has(to)) return;
    for (const message of held) await this.tell(to, message);
  }

  // The answer goes to `onAnswer` instead of the harness; it lasts as long as the session.
  ask(sessionId: string, request: CoreRequest, onAnswer: CoreRequestHandler): void {
    const live = this.#running(sessionId);
    this.#asked.set(askedKey(sessionId, request.payload.requestId), onAnswer);
    live.session.report(request);
  }

  // `onAnswer` runs once the user's approve or decline is recorded.
  askApproval(
    sessionId: string,
    request: Omit<PermissionRequest["payload"], "options"> & { approve: string; decline: string },
    onAnswer: (approved: boolean) => Promise<void>,
  ): void {
    const { approve, decline, ...payload } = request;
    const options: PermissionRequest["payload"]["options"] = [
      { optionId: "approve", label: approve, kind: "allow_once" },
      { optionId: "decline", label: decline, kind: "reject_once" },
    ];
    this.ask(
      sessionId,
      { type: "permission.requested", payload: { ...payload, options } },
      (command) => {
        if (command.type !== "answerPermission") throw new AnswerError("This is an approval.");
        const approved = command.optionId === "approve";
        return {
          resolution: {
            type: "permission.resolved",
            payload: {
              requestId: payload.requestId,
              outcome: approved ? "allowed" : "denied",
              optionId: command.optionId,
              answeredBy: "user",
            },
          },
          afterwards: () => onAnswer(approved),
        };
      },
    );
  }

  // `idle` ends the agent as finished, to be resumed when next needed. A lead's stop (`by`)
  // interrupts the turn first, so the harness closes it in its own records before it exits.
  async stop(sessionId: string, idle = false, by?: StoppedBy): Promise<void> {
    const live = this.#running(sessionId);
    live.stopping = true;
    if (by !== undefined) {
      live.stoppedBy = by;
      if (live.turn !== undefined) await this.#interrupt(live, live.turn);
    }
    await live.session.send({ type: "stop", ...(idle ? { idle } : {}) });
  }

  // It never began on its message, so it ends as failed.
  async stopUnanswered(sessionId: string): Promise<void> {
    const live = this.#running(sessionId);
    live.stopping = true;
    await live.session.send({ type: "stop", unanswered: true });
  }

  // Bounded: a harness that does not end its turn in time is stopped all the same.
  async #interrupt(live: LiveSession, turn: PromiseWithResolvers<void>): Promise<void> {
    try {
      await live.session.send({ type: "interrupt" });
    } catch (error) {
      // It ended or is ending on its own.
      if (error instanceof SessionStateError) return;
      throw error;
    }
    await Promise.race([turn.promise, delay(INTERRUPT_GRACE_MS, undefined, { ref: false })]);
  }

  isRunning(sessionId: string): boolean {
    return this.#live.has(sessionId);
  }

  // An event the core adds to a session that has ended, such as its recounted usage.
  appendToEnded(sessionId: string, body: SessionEventBody): void {
    if (this.#live.has(sessionId)) throw new Error(`Session "${sessionId}" is still running.`);
    const event = {
      ...body,
      id: randomUUID(),
      sessionId,
      sequence: this.#store.nextSequence(sessionId),
      timestamp: new Date().toISOString(),
    } as SessionEvent;
    this.#publish(this.#store.append(event) ?? { event });
  }

  // Closed as a shutdown closes them: no end is recorded, so no stop or result reaches anyone, and
  // they carry on later like any interrupted session.
  async pause(sessionIds: string[]): Promise<void> {
    const paused = sessionIds.flatMap((id) => this.#live.get(id) ?? []);
    for (const live of paused) {
      live.stopListening();
      this.#forget(live.session.id);
    }
    const stops = await Promise.allSettled(
      paused.map(({ session }) => session.send({ type: "stop" })),
    );
    this.#store.interruptSessions(paused.map(({ session }) => session.id));
    const failures = stops.flatMap((stop) => (stop.status === "rejected" ? [stop.reason] : []));
    if (failures.length > 0) {
      throw new AggregateError(failures, "Some agents could not be paused and may still run.");
    }
  }

  // Recorded like a crash, so the sessions can be resumed later.
  async close(): Promise<void> {
    const running = [...this.#live.values()];
    this.#live.clear();
    for (const live of running) live.stopListening();
    const stops = await Promise.allSettled(
      running.map(({ session }) => session.send({ type: "stop" })),
    );
    this.#store.markInterrupted();
    const failures = stops.flatMap((stop) => (stop.status === "rejected" ? [stop.reason] : []));
    if (failures.length > 0) {
      throw new AggregateError(failures, "Some agents could not be stopped and may still run.");
    }
  }

  async #run(session: Session, record: NewSession, message: Message): Promise<SessionRecord> {
    this.#store.createSession(record);
    const ready = Promise.withResolvers<void>();
    const stopEvents = session.subscribe((event) => this.#record(live, event));
    const live: LiveSession = {
      session,
      stopListening: stopEvents,
      lastSequence: 0,
      recorded: true,
      conversation: record.options.resumeSessionId,
      firstMessage: ready.promise,
      stopping: false,
      stoppedBy: undefined,
      turn: undefined,
      ended: Promise.withResolvers<void>(),
      readOnly: (record.options.readOnlyPaths ?? []).length > 0,
    };
    this.#live.set(session.id, live);
    try {
      await session.send({ type: "start" });
      // A start that failed has already ended the session.
      if (this.#live.has(session.id)) {
        const { given, sees } = hasImage(message.attachments)
          ? await this.#withSight(record, message)
          : { given: message, sees: false };
        await session.send(this.#prompt(record, given, sees));
      } else {
        this.keepUnsent(record.id, message);
      }
    } catch (error) {
      // Without its message it would wait, open, for work that never comes.
      await this.stop(session.id).catch(() => undefined);
      throw error;
    } finally {
      live.firstMessage = undefined;
      ready.resolve();
    }
    const stored = this.#store.getSession(session.id);
    if (stored === undefined) throw new RecordNotFoundError("session");
    return stored;
  }

  // The agent has ended, so the message stays in the chat for its next start to pass on.
  keepUnsent(sessionId: string, { text, origin }: Message): void {
    this.appendToEnded(sessionId, {
      type: "message",
      payload: { role: "user", text, ...(origin === undefined ? {} : { origin }) },
    });
  }

  // Only for a message with an image, so no other message waits an extra turn of the event loop.
  // A model that cannot see images gets a description of each, read-only like the image (D-87).
  async #withSight(
    session: Pick<SessionRecord, "id" | "options">,
    message: Message,
  ): Promise<{ given: Message; sees: boolean }> {
    const attachments = message.attachments ?? [];
    if (await this.#seesImages(session.options)) return { given: message, sees: true };
    const described = await this.#describeImages(attachments, session.options.harness);
    if (described.length === 0) return { given: message, sees: false };
    const stored = this.#store.getSession(session.id);
    if (stored === undefined) throw new RecordNotFoundError("session");
    if (!hasAccess(stored.options, described)) {
      this.#store.updateSessionOptions(session.id, withAccess(stored.options, described));
    }
    return { given: { ...message, attachments: [...attachments, ...described] }, sees: false };
  }

  // Sent in the task, so the files go with it when it is deleted.
  #prompt(
    session: Pick<SessionRecord, "taskId" | "options">,
    message: Message,
    seesImages: boolean,
  ): SessionCommand {
    const { text, origin, attachments = [], reference = [] } = message;
    const files = filesOf(message);
    if (files.length === 0) {
      return { type: "prompt", text, ...(origin === undefined ? {} : { origin }) };
    }
    this.#store.linkAttachments(
      session.taskId,
      files.map((attachment) => attachment.id),
    );
    return {
      type: "prompt",
      text,
      ...(origin === undefined ? {} : { origin }),
      attachments: [
        ...forPrompt(attachments, seesImages),
        ...reference.map((attachment) => ({ ...attachment, reference: true as const })),
      ],
    };
  }

  #launch(options: SessionOptions): Session {
    const grant = this.#tools?.grant(options.connectorIds ?? []);
    const session = this.#createSession(
      options,
      grant === undefined ? {} : { toolServers: grant.servers },
    );
    grant?.bind(session.id);
    return session;
  }

  #running(sessionId: string): LiveSession {
    const live = this.#live.get(sessionId);
    if (live !== undefined) return live;
    if (this.#store.getSession(sessionId) === undefined) {
      throw new RecordNotFoundError("session");
    }
    throw new SessionNotRunningError();
  }

  #record(live: LiveSession, received: SessionEvent): void {
    const event = this.#finishedEnd(
      live,
      stamped(live, live.readOnly ? withoutAllowAlways(received) : received),
    );
    live.lastSequence = event.sequence;
    if (event.type === "turn.started") live.turn = Promise.withResolvers<void>();
    if (event.type === "turn.ended") {
      live.turn?.resolve();
      live.turn = undefined;
    }
    if (event.type === "session.started") live.conversation ??= event.payload.harnessSessionId;
    if (event.type === "session.ended") this.#forget(event.sessionId);
    if (!live.recorded) {
      this.#publish(event.type === "session.ended" ? this.#recordFailedEnd(event) : { event });
      return;
    }
    let stored: StoredEvent | undefined;
    try {
      stored = this.#store.append(event);
    } catch (error) {
      this.#publish({ event });
      this.#stopUnrecorded(live, error);
      return;
    }
    this.#publish(stored ?? { event });
    if (event.type === "permission.requested") this.#letThrough(live, event);
  }

  // The request stays in the trace, answered by the level that allowed it.
  #letThrough(live: LiveSession, request: PermissionRequest): void {
    // The core's own asks, such as a Library change, always wait for the user.
    if (this.#asked.has(askedKey(request.sessionId, request.payload.requestId))) return;
    const session = this.#store.getSession(request.sessionId);
    if (session === undefined) return;
    // A call to one of the session's own vendor apps is decided by that app's permission.
    const server = request.payload.tool?.server;
    if (server !== undefined && (session.options.vendorApps ?? []).includes(server)) {
      this.#answerForApp(live, session, request);
      return;
    }
    const level = this.#guard?.(session, request.payload);
    const allow = request.payload.options.find((option) => option.kind === "allow_once");
    if (level === undefined || allow === undefined) return;
    live.session
      .send({
        type: "answerPermission",
        requestId: request.payload.requestId,
        optionId: allow.optionId,
        answeredBy: { autonomy: level },
      })
      .catch((error: unknown) => {
        this.#publishError(live, "Autonomy could not answer a request.", errorMessage(error));
      });
  }

  // The app's permission answers its call; a refusal is explained to the agent.
  #answerForApp(live: LiveSession, session: SessionRecord, request: PermissionRequest): void {
    const verdict = this.#appGuard?.(session, request.payload);
    if (verdict === undefined) return;
    const kind = verdict.allow ? "allow_once" : "reject_once";
    const option = request.payload.options.find((candidate) => candidate.kind === kind);
    if (option === undefined) return;
    const answered = live.session.send({
      type: "answerPermission",
      requestId: request.payload.requestId,
      optionId: option.optionId,
      answeredBy: verdict.allow ? (verdict.by ?? "app") : "app",
    });
    const told = verdict.allow
      ? answered
      : answered.then(() =>
          this.tell(session.id, {
            text: verdict.reason,
            origin: { kind: "notice", summary: verdict.reason },
          }),
        );
    told.catch((error: unknown) => {
      this.#publishError(live, "An app's setting could not answer a request.", errorMessage(error));
    });
  }

  // A process that dies between turns once its work is done ends as an idle stop does: nothing
  // was lost, and it resumes when next needed. Its error stays in the trace.
  #finishedEnd(live: LiveSession, event: SessionEvent): SessionEvent {
    if (event.type !== "session.ended" || event.payload.reason !== "failed") return event;
    if (live.turn !== undefined || !live.recorded) return event;
    const { sessionId } = event;
    if (this.#store.latestTurn(sessionId)?.outcome !== "completed") return event;
    if (this.#store.owesTurn(sessionId) || this.#store.workingDelegation(sessionId) !== undefined) {
      return event;
    }
    const asking = this.#store
      .listPendingRequests()
      .requests.some((request) => request.event.sessionId === sessionId);
    if (asking) return event;
    return {
      ...event,
      payload: { reason: "exited", exitCode: event.payload.exitCode, idle: true },
    };
  }

  // One more try once stopped, so a brief storage failure does not leave the session stuck "running".
  #recordFailedEnd(event: SessionEndedEvent): PublishedEvent {
    const failed = { ...event, payload: { ...event.payload, reason: "failed" as const } };
    try {
      return this.#store.append(failed) ?? { event: failed };
    } catch {
      return { event: failed };
    }
  }

  #forget(sessionId: string): void {
    this.#live.get(sessionId)?.ended.resolve();
    this.#live.delete(sessionId);
    this.#held.delete(sessionId);
    this.#tools?.revoke(sessionId);
    for (const key of this.#asked.keys()) {
      if (key.startsWith(askedKey(sessionId, ""))) this.#asked.delete(key);
    }
  }

  // Work that cannot be recorded cannot be traced, so the agent is stopped.
  #stopUnrecorded(live: LiveSession, error: unknown): void {
    live.recorded = false;
    this.#forget(live.session.id);
    this.#publishError(live, NOT_RECORDED, errorMessage(error));
    live.session.send({ type: "stop" }).catch((stopError: unknown) => {
      this.#publishError(live, NOT_STOPPED, errorMessage(stopError));
    });
  }

  // Never stored, so reusing the last sequence clashes with nothing in the log.
  #publishError(live: LiveSession, message: string, detail: string): void {
    this.#publish({
      event: {
        id: randomUUID(),
        sessionId: live.session.id,
        sequence: live.lastSequence,
        timestamp: new Date().toISOString(),
        type: "error",
        payload: { message, detail, fatal: true },
      },
    });
  }

  // Events made by a listener wait their turn, so every listener sees store order.
  #publish(published: PublishedEvent): void {
    this.#outbox.push(published);
    if (this.#publishing) return;
    this.#publishing = true;
    try {
      for (let next = this.#outbox.shift(); next !== undefined; next = this.#outbox.shift()) {
        for (const listener of this.#listeners) this.#deliver(listener, next);
      }
    } finally {
      this.#publishing = false;
    }
  }

  // Already saved, so one failing listener must not hide it from the others.
  #deliver(listener: RegistryListener, published: PublishedEvent): void {
    try {
      listener(published);
    } catch (error) {
      console.error(`A listener failed on a "${published.event.type}" event.`, error);
    }
  }
}
