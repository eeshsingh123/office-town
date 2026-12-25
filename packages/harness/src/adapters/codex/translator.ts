import type { ActionKind, PermissionOption, UsageLimit } from "@office-town/contract";
import type { z } from "zod";
import type {
  AdapterEvent,
  AnsweredQuestion,
  InlineImage,
  LaunchOptions,
  Translation,
  Translator,
} from "../../adapter.ts";
import { type JsonRpcId, JsonRpcPeer, METHOD_NOT_FOUND } from "../../json-rpc.ts";
import { usageWindow } from "../../usage-window.ts";
import {
  appApprovalParamsSchema,
  approvalParamsSchema,
  appToolName,
  type Breakdown,
  deltaSchema,
  errorNoticeSchema,
  type Item,
  itemNoticeSchema,
  planSchema,
  type RateLimits,
  rateLimitsNoticeSchema,
  SERVER_PREFIX,
  threadNoticeSchema,
  threadResultSchema,
  tokenUsageSchema,
  turnCompletedSchema,
  turnResultSchema,
  turnStartedSchema,
  userInputParamsSchema,
} from "./messages.ts";

const NOTHING: Translation = { events: [], outgoing: [] };

// An app's call, decided by the core from the app's permission (D-68, D-96).
const APP_OPTIONS: PermissionOption[] = [
  { optionId: "accept", label: "Allow", kind: "allow_once" },
  { optionId: "decline", label: "Deny", kind: "reject_once" },
];
type AppApproval = z.infer<typeof appApprovalParamsSchema>;
const elicitationAnswer = (action: string) => ({ action, content: null, _meta: null });
const APPROVALS = new Set([
  "item/commandExecution/requestApproval",
  "item/fileChange/requestApproval",
]);
export const CLIENT_INFO = { name: "office_town", title: "Office Town", version: "0.1.0" };

// Codex's own answers to an approval, as the options the user picks from.
const APPROVAL_OPTIONS: PermissionOption[] = [
  { optionId: "accept", label: "Allow", kind: "allow_once" },
  { optionId: "acceptForSession", label: "Allow for this session", kind: "allow_always" },
  { optionId: "decline", label: "Deny", kind: "reject_once" },
];

// Ask: Codex asks before anything it does not trust, inside a sandbox that writes only the
// workspace. Bypass: it asks nothing and the sandbox is off.
export const PERMISSIONS = {
  ask: { approvalPolicy: "untrusted", sandbox: "workspace-write" },
  bypass: { approvalPolicy: "never", sandbox: "danger-full-access" },
} as const;

const KINDS: Record<string, ActionKind> = {
  commandExecution: "execute",
  fileChange: "edit",
  mcpToolCall: "other",
  dynamicToolCall: "other",
  webSearch: "fetch",
  imageView: "read",
  collabAgentToolCall: "other",
};

// Only a spawn starts a sub-agent; Codex's other sub-agent tools are steps of the agent itself.
const isSpawn = (item: Item) => item.type === "collabAgentToolCall" && item.tool === "spawnAgent";

const COLLAB_TITLES: Record<string, string> = {
  wait: "Wait for sub-agents",
  sendInput: "Message a sub-agent",
  sendMessage: "Message a sub-agent",
  followupTask: "Give a sub-agent more work",
  resumeAgent: "Resume a sub-agent",
  interruptAgent: "Stop a sub-agent",
  closeAgent: "Close a sub-agent",
  listAgents: "List sub-agents",
};

// Since 0.179 a sub-agent starts with only its path, such as "/root/say_pineapple".
function taskOf(path: string | null | undefined): string {
  const words = (path ?? "").split("/").at(-1)?.replaceAll(/[_-]+/g, " ").trim() ?? "";
  return words === "" ? "Sub-agent" : words.charAt(0).toUpperCase() + words.slice(1);
}

function titleOf(item: Item): string {
  switch (item.type) {
    case "commandExecution":
      return item.command ?? "Run a command";
    case "fileChange":
      return `Edit ${(item.changes ?? []).map((change) => change.path).join(", ")}`;
    case "mcpToolCall":
    case "dynamicToolCall":
      return item.server === undefined ? (item.tool ?? "Tool call") : `${item.server} ${item.tool}`;
    case "webSearch":
      return `Search the web for ${item.query ?? ""}`.trim();
    case "imageView":
      return `View ${item.path ?? "an image"}`;
    default:
      if (isSpawn(item)) return item.prompt ?? "Sub-agent";
      return COLLAB_TITLES[item.tool ?? ""] ?? "Sub-agent tool";
  }
}

function inputOf(item: Item): unknown {
  switch (item.type) {
    case "commandExecution":
      return { command: item.command, cwd: item.cwd };
    case "fileChange":
      return { changes: item.changes };
    case "webSearch":
      return { query: item.query };
    default:
      return item.arguments ?? (item.prompt ? { prompt: item.prompt } : {});
  }
}

function resultOf(item: Item): string {
  if (item.error) return item.error.message;
  if (item.result) return item.result.content.map((part) => part.text ?? "").join("");
  return item.aggregatedOutput ?? "";
}

const failed = (status: string | undefined) =>
  status === "failed" || status === "declined" || status === "error";

export function limitsOf(limits: RateLimits): UsageLimit[] {
  return [limits.primary, limits.secondary].flatMap((window) => {
    if (!window) return [];
    return [
      {
        ...usageWindow(window.windowDurationMins ?? 0),
        usedFraction: Math.max(0, window.usedPercent) / 100,
        ...(window.resetsAt ? { resetsAt: new Date(window.resetsAt * 1000).toISOString() } : {}),
      },
    ];
  });
}

const minus = (a: Breakdown, b: Breakdown | undefined): Breakdown => ({
  inputTokens: a.inputTokens - (b?.inputTokens ?? 0),
  cachedInputTokens: a.cachedInputTokens - (b?.cachedInputTokens ?? 0),
  outputTokens: a.outputTokens - (b?.outputTokens ?? 0),
});

const plus = (a: Breakdown, b: Breakdown): Breakdown => ({
  inputTokens: a.inputTokens + b.inputTokens,
  cachedInputTokens: a.cachedInputTokens + b.cachedInputTokens,
  outputTokens: a.outputTokens + b.outputTokens,
});

const NO_USE: Breakdown = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };

// A sub-agent runs in a thread of its own, shown as the action that started it: its steps go
// under that action, which stays open until the thread's turn ends.
interface SubAgentThread {
  actionId: string;
  open: boolean;
  title: string;
  // The action the spawning agent itself sits under, for a sub-agent's own sub-agents.
  parent: string | undefined;
  lastMessage: string;
  total: Breakdown | undefined;
}

export class CodexTranslator implements Translator {
  readonly #peer = new JsonRpcPeer();
  readonly #options: LaunchOptions;
  readonly #queuedPrompts: object[][] = [];
  // Sent into the running turn, oldest first, until Codex answers.
  readonly #steering: object[][] = [];
  readonly #started = new Set<string>();
  readonly #outputs = new Map<string, string>();
  // What each edit changes, which its ask leaves out.
  readonly #changes = new Map<string, NonNullable<Item["changes"]>>();
  readonly #permissions = new Map<string, JsonRpcId>();
  readonly #appCalls = new Map<string, JsonRpcId>();
  readonly #questions = new Map<string, JsonRpcId>();
  #threadId: string | undefined;
  #turnId: string | undefined;
  #turnActive = false;
  // Codex reports the thread's running total; a turn's own use is the difference.
  #total: Breakdown | undefined;
  #turnStartTotal: Breakdown | undefined;
  #last: Breakdown | undefined;
  // Sub-agents by their thread, and what they used since the last turn ended, which the turn that
  // ends next counts: a sub-agent that outlives the turn is counted in the next one.
  readonly #subAgents = new Map<string, SubAgentThread>();
  #subAgentUse: Breakdown = NO_USE;

  constructor(options: LaunchOptions) {
    this.#options = options;
  }

  open(): string[] {
    return [this.#peer.request("initialize", { clientInfo: CLIENT_INFO, capabilities: null })];
  }

  receive(line: string): Translation {
    const incoming = this.#peer.parse(line);
    switch (incoming.kind) {
      case "result":
        return this.#result(incoming.method, incoming.result);
      case "error":
        return this.#failure(incoming.method, incoming.message);
      case "notification":
        return this.#notification(incoming.method, incoming.params);
      case "request":
        return this.#request(incoming.id, incoming.method, incoming.params);
    }
  }

  waiting(): number {
    return this.#queuedPrompts.length + this.#steering.length;
  }

  // During a turn a prompt goes into it, once the turn's id is known; a refused one waits it out.
  prompt(text: string, images: InlineImage[]): Translation {
    this.#queuedPrompts.push([
      { type: "text", text, text_elements: [] },
      ...images.map(({ mimeType, data }) => ({
        type: "image",
        url: `data:${mimeType};base64,${data}`,
      })),
    ]);
    return this.#turnActive ? this.#steer() : this.#nextPrompt();
  }

  #steer(): Translation {
    if (this.#turnId === undefined) return NOTHING;
    const expectedTurnId = this.#turnId;
    const steers = this.#queuedPrompts.splice(0);
    this.#steering.push(...steers);
    return {
      events: [],
      outgoing: steers.map((input) =>
        this.#peer.request("turn/steer", { threadId: this.#threadId, input, expectedTurnId }),
      ),
    };
  }

  answerPermission(requestId: string, option: PermissionOption): Translation {
    const call = this.#appCalls.get(requestId);
    if (call !== undefined) {
      this.#appCalls.delete(requestId);
      return {
        events: [],
        outgoing: [this.#peer.respond(call, elicitationAnswer(option.optionId))],
      };
    }
    const id = this.#permissions.get(requestId);
    if (id === undefined) throw new Error(`Unknown permission request "${requestId}".`);
    this.#permissions.delete(requestId);
    return { events: [], outgoing: [this.#peer.respond(id, { decision: option.optionId })] };
  }

  answerQuestion(requestId: string, answers: AnsweredQuestion[]): Translation {
    const id = this.#questions.get(requestId);
    if (id === undefined) throw new Error(`Unknown question "${requestId}".`);
    this.#questions.delete(requestId);
    const answered = Object.fromEntries(
      answers.map(({ question, selected }) => [question.questionId, { answers: selected }]),
    );
    return { events: [], outgoing: [this.#peer.respond(id, { answers: answered })] };
  }

  interrupt(): Translation {
    if (!this.#turnActive || this.#turnId === undefined) return NOTHING;
    const params = { threadId: this.#threadId, turnId: this.#turnId };
    const outgoing = [this.#peer.request("turn/interrupt", params)];
    const events: AdapterEvent[] = [];
    for (const [requestId, id] of this.#permissions) {
      outgoing.push(this.#peer.respond(id, { decision: "cancel" }));
      events.push({ type: "permission.resolved", payload: { requestId, outcome: "cancelled" } });
    }
    this.#permissions.clear();
    for (const [requestId, id] of this.#appCalls) {
      outgoing.push(this.#peer.respond(id, elicitationAnswer("cancel")));
      events.push({ type: "permission.resolved", payload: { requestId, outcome: "cancelled" } });
    }
    this.#appCalls.clear();
    return { events, outgoing };
  }

  #result(method: string, result: unknown): Translation {
    switch (method) {
      case "initialize":
        return { events: [], outgoing: [this.#peer.notify("initialized", {}), this.#openThread()] };
      case "thread/start":
      case "thread/resume":
        return this.#threadOpened(result);
      case "turn/start":
        this.#turnId = turnResultSchema.parse(result).turn.id;
        return this.#steer();
      // A new start, so the message counts as taken.
      case "turn/steer":
        this.#steering.shift();
        return { events: [{ type: "turn.started" }], outgoing: [] };
      default:
        return NOTHING;
    }
  }

  #openThread(): string {
    const { workspacePath, model, permissionMode, resumeSessionId } = this.#options;
    const params = {
      cwd: workspacePath,
      ...PERMISSIONS[permissionMode],
      ...(model === undefined ? {} : { model }),
    };
    return resumeSessionId === undefined
      ? this.#peer.request("thread/start", params)
      : this.#peer.request("thread/resume", { threadId: resumeSessionId, ...params });
  }

  #threadOpened(result: unknown): Translation {
    const { thread, model } = threadResultSchema.parse(result);
    this.#threadId = thread.id;
    const started: AdapterEvent = {
      type: "session.started",
      payload: { harnessSessionId: thread.id, ...(model === undefined ? {} : { model }) },
    };
    const next = this.#nextPrompt();
    return { events: [started, ...next.events], outgoing: next.outgoing };
  }

  #failure(method: string, message: string): Translation {
    if (method === "turn/interrupt") return NOTHING;
    if (method === "turn/steer") {
      const refused = this.#steering.shift();
      if (refused !== undefined) this.#queuedPrompts.unshift(refused);
      return this.#nextPrompt();
    }
    if (method !== "turn/start") {
      const error = `Codex rejected "${method}": ${message}`;
      return {
        events: [{ type: "error", payload: { message: error, fatal: true } }],
        outgoing: [],
      };
    }
    this.#turnActive = false;
    const next = this.#nextPrompt();
    return {
      events: [
        { type: "error", payload: { message, fatal: false } },
        { type: "turn.ended", payload: { outcome: "failed" } },
        ...next.events,
      ],
      outgoing: next.outgoing,
    };
  }

  #nextPrompt(): Translation {
    if (this.#threadId === undefined || this.#turnActive) return NOTHING;
    const input = this.#queuedPrompts.shift();
    if (input === undefined) return NOTHING;
    this.#turnActive = true;
    this.#turnId = undefined;
    this.#turnStartTotal = this.#total;
    const { effort } = this.#options;
    const params = { threadId: this.#threadId, input, ...(effort === undefined ? {} : { effort }) };
    return {
      events: [{ type: "turn.started" }],
      outgoing: [this.#peer.request("turn/start", params)],
    };
  }

  #notification(method: string, params: unknown): Translation {
    if (method === "account/rateLimits/updated") {
      const limits = limitsOf(rateLimitsNoticeSchema.parse(params).rateLimits);
      if (limits.length === 0) return NOTHING;
      return { events: [{ type: "limits.updated", payload: { limits } }], outgoing: [] };
    }
    const { threadId } = threadNoticeSchema.parse(params);
    if (threadId !== undefined && threadId !== this.#threadId) {
      const subAgent = this.#subAgents.get(threadId);
      return subAgent === undefined ? NOTHING : this.#subAgentNotice(subAgent, method, params);
    }
    switch (method) {
      case "item/agentMessage/delta":
        return this.#delta(params, undefined);
      case "item/commandExecution/outputDelta":
        return this.#output(params);
      case "item/started":
        return this.#itemStarted(itemNoticeSchema.parse(params).item, undefined);
      case "item/completed":
        return this.#itemCompleted(itemNoticeSchema.parse(params).item, undefined);
      case "turn/plan/updated": {
        const steps = planSchema
          .parse(params)
          .plan.map(({ step, status }, index) => ({ id: String(index + 1), title: step, status }));
        return { events: [{ type: "plan.updated", payload: { steps } }], outgoing: [] };
      }
      case "thread/tokenUsage/updated": {
        const { total, last, modelContextWindow } = tokenUsageSchema.parse(params).tokenUsage;
        this.#total = total;
        this.#last = last;
        if (!this.#turnActive) return NOTHING;
        // Sent after each model step, so a long turn's size is known as it grows (D-94).
        const contextTokens = last.inputTokens + last.outputTokens;
        const window = modelContextWindow == null ? {} : { contextWindow: modelContextWindow };
        return {
          events: [{ type: "context.measured", payload: { contextTokens, ...window } }],
          outgoing: [],
        };
      }
      case "error": {
        const notice = errorNoticeSchema.parse(params);
        if (notice.willRetry) return NOTHING;
        const message = notice.error.message;
        return { events: [{ type: "error", payload: { message, fatal: false } }], outgoing: [] };
      }
      case "turn/completed":
        return this.#turnCompleted(params);
      default:
        return NOTHING;
    }
  }

  // What a sub-agent's own thread sends; its plan, errors and context size stay its own.
  #subAgentNotice(subAgent: SubAgentThread, method: string, params: unknown): Translation {
    switch (method) {
      case "item/agentMessage/delta":
        return this.#delta(params, subAgent.actionId);
      case "item/commandExecution/outputDelta":
        return this.#output(params);
      case "item/started":
        return this.#itemStarted(itemNoticeSchema.parse(params).item, subAgent.actionId);
      case "item/completed": {
        const { item } = itemNoticeSchema.parse(params);
        if (item.type === "agentMessage" && item.text) subAgent.lastMessage = item.text;
        return this.#itemCompleted(item, subAgent.actionId);
      }
      // Given more work after it ended, it works again under an action of its own.
      case "turn/started": {
        if (subAgent.open) return NOTHING;
        subAgent.actionId = turnStartedSchema.parse(params).turn.id;
        subAgent.lastMessage = "";
        return { events: [this.#subAgentStarted(subAgent, {})], outgoing: [] };
      }
      case "turn/completed": {
        const { turn } = turnCompletedSchema.parse(params);
        const done = turn.status === "completed";
        const result = subAgent.lastMessage || turn.error?.message || "";
        return { events: this.#subAgentEnded(subAgent, done, result), outgoing: [] };
      }
      case "thread/tokenUsage/updated": {
        const { total } = tokenUsageSchema.parse(params).tokenUsage;
        this.#subAgentUse = plus(this.#subAgentUse, minus(total, subAgent.total));
        subAgent.total = total;
        return NOTHING;
      }
      default:
        return NOTHING;
    }
  }

  #subAgentStarted(subAgent: SubAgentThread, input: object): AdapterEvent {
    subAgent.open = true;
    return {
      type: "action.started",
      payload: {
        actionId: subAgent.actionId,
        kind: "delegate",
        title: subAgent.title,
        input,
        ...(subAgent.parent === undefined ? {} : { parentActionId: subAgent.parent }),
      },
    };
  }

  #subAgentEnded(subAgent: SubAgentThread, done: boolean, result: string): AdapterEvent[] {
    if (!subAgent.open) return [];
    subAgent.open = false;
    const outcome = done ? "completed" : "failed";
    return [{ type: "action.ended", payload: { actionId: subAgent.actionId, outcome, result } }];
  }

  // Codex's own word for a sub-agent since 0.179: the spawn names its thread at once, and it ends
  // when that thread's turn does or when Codex says it completed, whichever comes first.
  #subAgentActivity(item: Item, parent: string | undefined): AdapterEvent[] {
    const threadId = item.agentThreadId;
    if (threadId === undefined) return [];
    const known = this.#subAgents.get(threadId);
    if (item.kind === "started") {
      if (known !== undefined) return [];
      const subAgent: SubAgentThread = {
        actionId: item.id,
        open: false,
        title: taskOf(item.agentPath),
        parent,
        lastMessage: "",
        total: undefined,
      };
      this.#subAgents.set(threadId, subAgent);
      const input = { name: subAgent.title, ...(item.model ? { model: item.model } : {}) };
      return [this.#subAgentStarted(subAgent, input)];
    }
    if (known === undefined) return [];
    if (item.kind === "completed") return this.#subAgentEnded(known, true, known.lastMessage);
    if (item.kind === "interrupted") return this.#subAgentEnded(known, false, known.lastMessage);
    return [];
  }

  // Before 0.179, and still for some models, a `spawnAgent` call names the thread once it ends.
  #spawned(item: Item, parent: string | undefined): AdapterEvent[] {
    const threads = item.receiverThreadIds ?? [];
    if (failed(item.status) || item.error || threads.length === 0) {
      const outcome = failed(item.status) || item.error ? "failed" : "completed";
      const result = resultOf(item);
      return [{ type: "action.ended", payload: { actionId: item.id, outcome, result } }];
    }
    for (const threadId of threads) {
      this.#subAgents.set(threadId, {
        actionId: item.id,
        open: true,
        title: titleOf(item),
        parent,
        lastMessage: "",
        total: undefined,
      });
    }
    return [];
  }

  #delta(params: unknown, parent: string | undefined): Translation {
    const { delta } = deltaSchema.parse(params);
    if (delta === "") return NOTHING;
    const payload = { text: delta, ...(parent === undefined ? {} : { parentActionId: parent }) };
    return { events: [{ type: "message.delta", payload }], outgoing: [], partial: true };
  }

  #output(params: unknown): Translation {
    const { itemId, delta } = deltaSchema.parse(params);
    if (!this.#started.has(itemId)) return NOTHING;
    const output = (this.#outputs.get(itemId) ?? "") + delta;
    this.#outputs.set(itemId, output);
    return {
      events: [{ type: "action.updated", payload: { actionId: itemId, output } }],
      outgoing: [],
    };
  }

  #itemStarted(item: Item, parent: string | undefined): Translation {
    if (item.type === "subAgentActivity") {
      return { events: this.#subAgentActivity(item, parent), outgoing: [] };
    }
    return { events: this.#startAction(item, parent), outgoing: [] };
  }

  #startAction(item: Item, parent: string | undefined): AdapterEvent[] {
    const kind = isSpawn(item) ? "delegate" : KINDS[item.type];
    if (kind === undefined || this.#started.has(item.id)) return [];
    this.#started.add(item.id);
    const own = this.#options.toolServers.some((server) => server.name === item.server);
    const locations = (item.changes ?? []).map((change) => change.path);
    if (item.changes !== undefined && locations.length > 0) {
      this.#changes.set(item.id, item.changes);
    }
    return [
      {
        type: "action.started",
        payload: {
          actionId: item.id,
          kind,
          title: titleOf(item),
          input: inputOf(item),
          ...(locations.length > 0 ? { locations } : {}),
          ...(own && item.server && item.tool
            ? { tool: { server: item.server, name: item.tool } }
            : {}),
          ...(parent === undefined ? {} : { parentActionId: parent }),
        },
      },
    ];
  }

  #itemCompleted(item: Item, parent: string | undefined): Translation {
    const under = parent === undefined ? {} : { parentActionId: parent };
    if (item.type === "agentMessage") {
      if (!item.text) return NOTHING;
      const message: AdapterEvent = {
        type: "message",
        payload: { role: "assistant", text: item.text, ...under },
      };
      return { events: [message], outgoing: [] };
    }
    if (item.type === "reasoning") {
      const parts = item.content?.filter((part): part is string => typeof part === "string");
      const text = (item.summary?.length ? item.summary : (parts ?? [])).join("\n\n");
      if (text === "") return NOTHING;
      return { events: [{ type: "reasoning", payload: { text, ...under } }], outgoing: [] };
    }
    if (item.type === "subAgentActivity") {
      return { events: this.#subAgentActivity(item, parent), outgoing: [] };
    }
    const events = this.#startAction(item, parent);
    if (!this.#started.delete(item.id)) return { events, outgoing: [] };
    if (isSpawn(item)) return { events: [...events, ...this.#spawned(item, parent)], outgoing: [] };
    this.#outputs.delete(item.id);
    this.#changes.delete(item.id);
    events.push({
      type: "action.ended",
      payload: {
        actionId: item.id,
        outcome: failed(item.status) || item.error ? "failed" : "completed",
        result: resultOf(item),
      },
    });
    return { events, outgoing: [] };
  }

  #turnCompleted(params: unknown): Translation {
    const { turn } = turnCompletedSchema.parse(params);
    this.#turnActive = false;
    const events: AdapterEvent[] = [];
    const outcome =
      turn.status === "interrupted"
        ? "interrupted"
        : turn.status === "failed"
          ? "failed"
          : "completed";
    if (outcome === "failed" && turn.error) {
      events.push({ type: "error", payload: { message: turn.error.message, fatal: false } });
    }
    const own = this.#total === undefined ? undefined : minus(this.#total, this.#turnStartTotal);
    const used = own === undefined ? undefined : plus(own, this.#subAgentUse);
    if (own !== undefined) this.#subAgentUse = NO_USE;
    const last = this.#last;
    events.push({
      type: "turn.ended",
      payload: {
        outcome,
        // OpenAI counts cached input inside the input, as the contract does.
        ...(used === undefined
          ? {}
          : {
              usage: {
                inputTokens: used.inputTokens,
                outputTokens: used.outputTokens,
                cachedInputTokens: used.cachedInputTokens,
                ...(last === undefined
                  ? {}
                  : { contextTokens: last.inputTokens + last.outputTokens }),
              },
            }),
      },
    });
    const next = this.#nextPrompt();
    return { events: [...events, ...next.events], outgoing: next.outgoing };
  }

  #request(id: JsonRpcId, method: string, params: unknown): Translation {
    if (APPROVALS.has(method)) return this.#approval(id, method, params);
    if (method === "item/tool/requestUserInput") return this.#question(id, params);
    const app = appApprovalParamsSchema.safeParse(params);
    if (method === "mcpServer/elicitation/request" && app.success) {
      // Codex 0.167 asks for the core's own tools too, whatever their approval mode; they never
      // ask, since what they lead to is guarded where it happens (D-41).
      const own = this.#options.toolServers.some(({ name }) => name === app.data.serverName);
      if (own)
        return { events: [], outgoing: [this.#peer.respond(id, elicitationAnswer("accept"))] };
      return this.#appApproval(id, app.data);
    }
    // Anything else Codex asks, such as an MCP server's form, is turned down.
    return { events: [], outgoing: [this.#peer.reject(id, METHOD_NOT_FOUND, "Not supported")] };
  }

  #approval(id: JsonRpcId, method: string, params: unknown): Translation {
    const approval = approvalParamsSchema.parse(params);
    const requestId = `permission-${id}`;
    this.#permissions.set(requestId, id);
    const command = method === "item/commandExecution/requestApproval";
    const title = command ? (approval.command ?? "Run a command") : "Edit files";
    const changes = this.#changes.get(approval.itemId);
    const events: AdapterEvent[] = [
      {
        type: "permission.requested",
        payload: {
          requestId,
          actionId: approval.itemId,
          title,
          input: {
            command: approval.command,
            cwd: approval.cwd,
            reason: approval.reason,
            ...(changes === undefined ? {} : { changes }),
          },
          options: APPROVAL_OPTIONS,
          kind: command ? "execute" : "edit",
          // So the core can keep the change out of read-only folders.
          ...(changes === undefined ? {} : { locations: changes.map((change) => change.path) }),
        },
      },
    ];
    return { events, outgoing: [] };
  }

  // The app is named by its connector id, as the session's allowed apps name it.
  #appApproval(id: JsonRpcId, { serverName, _meta }: AppApproval): Translation {
    const requestId = `app-${id}`;
    this.#appCalls.set(requestId, id);
    const server = _meta.connector_id ?? `${SERVER_PREFIX}${serverName}`;
    const name = appToolName(_meta.tool_name);
    const app = _meta.connector_name ?? serverName;
    return {
      events: [
        {
          type: "permission.requested",
          payload: {
            requestId,
            title: `${name} in ${app}`,
            input: _meta.tool_params ?? {},
            options: APP_OPTIONS,
            kind: "other",
            tool: { server, name },
          },
        },
      ],
      outgoing: [],
    };
  }

  #question(id: JsonRpcId, params: unknown): Translation {
    const { questions, itemId } = userInputParamsSchema.parse(params);
    const requestId = `question-${id}`;
    this.#questions.set(requestId, id);
    return {
      events: [
        {
          type: "question.requested",
          payload: {
            requestId,
            actionId: itemId,
            questions: questions.map((question) => ({
              questionId: question.id,
              text: question.question,
              ...(question.header ? { header: question.header } : {}),
              options: (question.options ?? []).map(({ label, description }) => ({
                label,
                ...(description ? { description } : {}),
              })),
              multiSelect: false,
            })),
          },
        },
      ],
      outgoing: [],
    };
  }
}
