import { z } from "zod";
import { sentAttachmentSchema } from "./attachments.ts";
import { answeredBySchema } from "./autonomy.ts";
import { subAgentSupportSchema } from "./capabilities.ts";
import { checkItemSchema } from "./checks.ts";
import { milestoneCheckSchema } from "./milestones.ts";
import { approvedPieceSchema, proposedPieceSchema } from "./plans.ts";
import { proposalPlaceSchema, teamSchema } from "./team.ts";

export const tokenUsageSchema = z.object({
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  cachedInputTokens: z.number().int().nonnegative().optional(),
  // How long the conversation was at the turn's last model step; every step re-reads all of it.
  contextTokens: z.number().int().nonnegative().optional(),
  costUsd: z.number().nonnegative().optional(),
});
export type TokenUsage = z.infer<typeof tokenUsageSchema>;

const planStepSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  status: z.enum(["pending", "in_progress", "completed"]),
});
export type PlanStep = z.infer<typeof planStepSchema>;

export const actionKindSchema = z.enum([
  "read",
  "edit",
  "delete",
  "move",
  "search",
  "execute",
  "fetch",
  "think",
  "delegate",
  "other",
]);
export type ActionKind = z.infer<typeof actionKindSchema>;

const permissionOptionSchema = z.object({
  optionId: z.string().min(1),
  label: z.string(),
  kind: z.enum(["allow_once", "allow_always", "reject_once", "reject_always"]),
});
export type PermissionOption = z.infer<typeof permissionOptionSchema>;

const questionSchema = z.object({
  questionId: z.string().min(1),
  text: z.string().min(1),
  header: z.string().optional(),
  options: z.array(z.object({ label: z.string().min(1), description: z.string().optional() })),
  multiSelect: z.boolean(),
});
export type Question = z.infer<typeof questionSchema>;

// The user's own words when no option fits.
export const questionAnswerSchema = z.object({
  questionId: z.string().min(1),
  selected: z.array(z.string().min(1)).min(1),
});
export type QuestionAnswer = z.infer<typeof questionAnswerSchema>;

export const teamToolServer = "office-town";
// How `delegate` answers for a busy worker, so a trace can tell it from a hand-off.
export const queuedDelegation = "Queued for ";

// Why the core, not the user, sent an agent a message.
export const messageOriginSchema = z.discriminatedUnion("kind", [
  // `summary` is the one line shown; `from` is the lead that handed the work over.
  z.object({
    kind: z.literal("brief"),
    summary: z.string().min(1),
    from: z.string().min(1).optional(),
  }),
  z.object({
    kind: z.literal("result"),
    delegationId: z.string().min(1),
    agentId: z.string().min(1),
    outcome: z.enum(["done", "failed", "stopped"]),
  }),
  // News of a piece still at work, such as a worker waiting on its sub-agents; never its result.
  z.object({
    kind: z.literal("interim"),
    delegationId: z.string().min(1),
    agentId: z.string().min(1),
    // One line for the user, such as "Sam is waiting on 2 sub-agents; its result follows".
    summary: z.string().min(1),
  }),
  // The user's answer to a request a tool put in Needs you.
  z.object({ kind: z.literal("answer"), requestId: z.string().min(1) }),
  // News such as a change to the agent's team.
  z.object({ kind: z.literal("notice"), summary: z.string().min(1) }),
  // A piece of the chief's plan ended, with its department's result.
  z.object({
    kind: z.literal("piece"),
    pieceId: z.string().min(1),
    outcome: z.enum(["done", "failed", "stopped"]),
  }),
  // Another agent's words, such as the chief's to a lead at work.
  z.object({ kind: z.literal("message"), from: z.string().min(1) }),
  // The user's change to a list of milestones or steps, word for word.
  z.object({ kind: z.literal("milestones"), summary: z.string().min(1) }),
  // What a checker found on a milestone, as it was then.
  z.object({
    kind: z.literal("check"),
    milestoneId: z.string().min(1),
    title: z.string().min(1),
    outcome: z.enum(["reached", "back", "undecided"]),
    checkerId: z.string().min(1),
    checks: z.array(milestoneCheckSchema),
  }),
  // The first message of a session that carries on from `fromSessionId` with a handover (D-94).
  z.object({ kind: z.literal("handover"), fromSessionId: z.string().min(1) }),
]);
export type MessageOrigin = z.infer<typeof messageOriginSchema>;

export const usageLimitSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  usedFraction: z.number().nonnegative(),
  resetsAt: z.iso.datetime().optional(),
});
export type UsageLimit = z.infer<typeof usageLimitSchema>;

// The whole text always follows as a message or reasoning event, so fragments can be ignored.
const deltaSchema = z.object({
  text: z.string().min(1),
  parentActionId: z.string().optional(),
});

// Set when the text is only part of `bytes`. `truncated`: the stored copy was cut at the size cap.
const overflowSchema = z.object({
  bytes: z.number().int().positive(),
  truncated: z.boolean(),
});
export type Overflow = z.infer<typeof overflowSchema>;

// A lead that stopped its worker, with the reason it gave.
const stoppedBySchema = z.object({
  agentId: z.string().min(1),
  reason: z.string().min(1),
});
export type StoppedBy = z.infer<typeof stoppedBySchema>;

const payloadSchemas = {
  "session.started": z.object({
    harnessSessionId: z.string().min(1),
    model: z.string().optional(),
    // What the release this session runs on shares of its sub-agents.
    subAgents: subAgentSupportSchema.optional(),
  }),
  "session.ended": z.object({
    reason: z.enum(["stopped", "exited", "failed"]),
    exitCode: z.number().int().nullable(),
    // Stopped while idle; it resumes when next needed.
    idle: z.literal(true).optional(),
    // Failed because it was sent a message and never began on it.
    unanswered: z.literal(true).optional(),
    // Stopped by its lead rather than the user.
    stoppedBy: stoppedBySchema.optional(),
  }),
  // How many of the user messages last sent wait for the agent's current step to end (D-134).
  "message.waiting": z.object({ count: z.number().int().nonnegative() }),
  "turn.started": z.object({ turnId: z.string().min(1) }),
  "turn.ended": z.object({
    turnId: z.string().min(1),
    outcome: z.enum(["completed", "interrupted", "failed"]),
    usage: tokenUsageSchema.optional(),
  }),
  message: z.object({
    role: z.enum(["user", "assistant"]),
    text: z.string(),
    parentActionId: z.string().optional(),
    // Set on a message the core sent in the user's place.
    origin: messageOriginSchema.optional(),
    attachments: z.array(sentAttachmentSchema).optional(),
  }),
  reasoning: z.object({
    text: z.string(),
    parentActionId: z.string().optional(),
  }),
  "message.delta": deltaSchema,
  "reasoning.delta": deltaSchema,
  "plan.updated": z.object({ steps: z.array(planStepSchema) }),
  // How long the conversation is now, during a turn; never stored. `contextWindow` when the app
  // says how much the model holds (D-94).
  "context.measured": z.object({
    contextTokens: z.number().int().nonnegative(),
    contextWindow: z.number().int().positive().optional(),
  }),
  "action.started": z.object({
    actionId: z.string().min(1),
    kind: actionKindSchema,
    title: z.string(),
    input: z.unknown(),
    // Set when the tool is on an MCP server the core attached.
    tool: z.object({ server: z.string().min(1), name: z.string().min(1) }).optional(),
    locations: z.array(z.string()).optional(),
    parentActionId: z.string().optional(),
    planStepId: z.string().optional(),
  }),
  "action.updated": z.object({
    actionId: z.string().min(1),
    title: z.string().optional(),
    output: z.string().optional(),
    overflow: overflowSchema.optional(),
  }),
  "action.ended": z.object({
    actionId: z.string().min(1),
    outcome: z.enum(["completed", "failed"]),
    result: z.string(),
    overflow: overflowSchema.optional(),
  }),
  // `kind` and `locations` of the action it asks for, read by the autonomy policy.
  "permission.requested": z.object({
    requestId: z.string().min(1),
    actionId: z.string().optional(),
    title: z.string(),
    input: z.unknown(),
    options: z.array(permissionOptionSchema).min(1),
    kind: actionKindSchema.optional(),
    locations: z.array(z.string()).optional(),
    // Set on a connector call the core holds for the user (D-67).
    tool: z.object({ server: z.string().min(1), name: z.string().min(1) }).optional(),
  }),
  "permission.resolved": z.object({
    requestId: z.string().min(1),
    outcome: z.enum(["allowed", "denied", "cancelled"]),
    optionId: z.string().optional(),
    answeredBy: answeredBySchema.optional(),
  }),
  "question.requested": z.object({
    requestId: z.string().min(1),
    actionId: z.string().optional(),
    questions: z.array(questionSchema).min(1),
  }),
  "question.resolved": z.object({
    requestId: z.string().min(1),
    outcome: z.enum(["answered", "cancelled"]),
    answers: z.array(questionAnswerSchema).optional(),
    answeredBy: answeredBySchema.optional(),
  }),
  // `departmentId` is set when it changes an existing department.
  "proposal.requested": z.object({
    requestId: z.string().min(1),
    team: teamSchema,
    reason: z.string().optional(),
    place: proposalPlaceSchema,
    departmentId: z.string().min(1).optional(),
  }),
  "proposal.resolved": z.object({
    requestId: z.string().min(1),
    outcome: z.enum(["approved", "revised", "declined", "cancelled"]),
    // After the user's changes.
    team: teamSchema.optional(),
    note: z.string().optional(),
    answeredBy: answeredBySchema.optional(),
  }),
  // `replan` is set when it changes an approved plan.
  "plan.requested": z.object({
    requestId: z.string().min(1),
    pieces: z.array(proposedPieceSchema).min(1),
    reason: z.string().optional(),
    replan: z.boolean(),
  }),
  "plan.resolved": z.object({
    requestId: z.string().min(1),
    outcome: z.enum(["approved", "revised", "declined", "cancelled"]),
    // After the user's changes.
    pieces: z.array(approvedPieceSchema).optional(),
    note: z.string().optional(),
    answeredBy: answeredBySchema.optional(),
  }),
  // A checker's list for the user to edit and approve (D-73).
  "checklist.requested": z.object({
    requestId: z.string().min(1),
    checkId: z.string().min(1),
    items: z.array(checkItemSchema).min(1),
  }),
  "checklist.resolved": z.object({
    requestId: z.string().min(1),
    outcome: z.enum(["approved", "declined", "cancelled"]),
    // After the user's changes.
    items: z.array(checkItemSchema).optional(),
  }),
  // A lead that failed again after its one retry (D-120), answered by the core: Try again or Stop.
  "retry.requested": z.object({
    requestId: z.string().min(1),
    // The error in one plain line, when the turn reported one.
    error: z.string().min(1).optional(),
  }),
  // "cancelled": the lead's next turn started some other way, or the task was stopped.
  "retry.resolved": z.object({
    requestId: z.string().min(1),
    outcome: z.enum(["retried", "stopped", "cancelled"]),
  }),
  "limits.updated": z.object({ limits: z.array(usageLimitSchema).min(1) }),
  // Added by the core after a session ends: tokens its turns did not report, read from the
  // harness's own records. Totals add it like a turn's usage.
  "usage.recounted": z.object({ usage: tokenUsageSchema }),
  error: z.object({
    message: z.string(),
    detail: z.string().optional(),
    fatal: z.boolean(),
    // The AI app has deleted the conversation this session was to continue.
    conversationLost: z.literal(true).optional(),
  }),
};

const envelopeShape = {
  id: z.uuid(),
  sessionId: z.string().min(1),
  sequence: z.number().int().positive(),
  timestamp: z.iso.datetime(),
};

function eventOf<T extends keyof typeof payloadSchemas>(type: T) {
  return z.object({ ...envelopeShape, type: z.literal(type), payload: payloadSchemas[type] });
}

export const sessionEventSchema = z.discriminatedUnion("type", [
  eventOf("session.started"),
  eventOf("session.ended"),
  eventOf("message.waiting"),
  eventOf("turn.started"),
  eventOf("turn.ended"),
  eventOf("message"),
  eventOf("reasoning"),
  eventOf("message.delta"),
  eventOf("reasoning.delta"),
  eventOf("plan.updated"),
  eventOf("context.measured"),
  eventOf("action.started"),
  eventOf("action.updated"),
  eventOf("action.ended"),
  eventOf("permission.requested"),
  eventOf("permission.resolved"),
  eventOf("question.requested"),
  eventOf("question.resolved"),
  eventOf("proposal.requested"),
  eventOf("proposal.resolved"),
  eventOf("plan.requested"),
  eventOf("plan.resolved"),
  eventOf("checklist.requested"),
  eventOf("checklist.resolved"),
  eventOf("retry.requested"),
  eventOf("retry.resolved"),
  eventOf("limits.updated"),
  eventOf("usage.recounted"),
  eventOf("error"),
]);
export type SessionEvent = z.infer<typeof sessionEventSchema>;

export type SessionEventBody = {
  [E in SessionEvent as E["type"]]: Pick<E, "type" | "payload">;
}[SessionEvent["type"]];

// The events behind the blocked queue.
export const userRequestEventSchema = z.discriminatedUnion("type", [
  eventOf("permission.requested"),
  eventOf("question.requested"),
  eventOf("proposal.requested"),
  eventOf("plan.requested"),
  eventOf("checklist.requested"),
  eventOf("retry.requested"),
]);
export type UserRequestEvent = z.infer<typeof userRequestEventSchema>;
