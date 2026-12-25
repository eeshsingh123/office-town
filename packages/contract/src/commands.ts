import { z } from "zod";
import { attachmentSchema } from "./attachments.ts";
import { answeredBySchema } from "./autonomy.ts";
import { checkItemSchema } from "./checks.ts";
import { messageOriginSchema, questionAnswerSchema } from "./events.ts";
import { approvedPieceSchema } from "./plans.ts";
import { teamSchema } from "./team.ts";

const answerPermissionSchema = z.object({
  type: z.literal("answerPermission"),
  requestId: z.string().min(1),
  optionId: z.string().min(1),
});

const answerQuestionSchema = z.object({
  type: z.literal("answerQuestion"),
  requestId: z.string().min(1),
  answers: z.array(questionAnswerSchema).min(1),
});

const answerProposalSchema = z.object({
  type: z.literal("answerProposal"),
  requestId: z.string().min(1),
  answer: z.discriminatedUnion("outcome", [
    z.object({ outcome: z.literal("approved"), team: teamSchema }),
    z.object({ outcome: z.literal("revised"), note: z.string().trim().min(1) }),
    z.object({ outcome: z.literal("declined"), note: z.string().trim().optional() }),
  ]),
});

const answerPlanSchema = z.object({
  type: z.literal("answerPlan"),
  requestId: z.string().min(1),
  answer: z.discriminatedUnion("outcome", [
    z.object({ outcome: z.literal("approved"), pieces: z.array(approvedPieceSchema).min(1) }),
    z.object({ outcome: z.literal("revised"), note: z.string().trim().min(1) }),
    z.object({ outcome: z.literal("declined"), note: z.string().trim().optional() }),
  ]),
});

const answerChecklistSchema = z.object({
  type: z.literal("answerChecklist"),
  requestId: z.string().min(1),
  answer: z.discriminatedUnion("outcome", [
    z.object({ outcome: z.literal("approved"), items: z.array(checkItemSchema).min(1) }),
    z.object({ outcome: z.literal("declined") }),
  ]),
});

// The user's answer to a lead stopped after an error (D-120).
const answerRetrySchema = z.object({
  type: z.literal("answerRetry"),
  requestId: z.string().min(1),
  answer: z.enum(["retry", "stop"]),
});

const interruptSchema = z.object({ type: z.literal("interrupt") });

// Starting and stopping belong to whoever owns the session, so only these reach a running agent.
export const agentCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("prompt"), text: z.string().min(1) }),
  answerPermissionSchema,
  answerQuestionSchema,
  answerProposalSchema,
  answerPlanSchema,
  answerChecklistSchema,
  answerRetrySchema,
  interruptSchema,
]);
export type AgentCommand = z.infer<typeof agentCommandSchema>;

// A proposal or a plan is the core's own request, so its answer never reaches the harness.
const sessionCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("start") }),
  z.object({
    type: z.literal("prompt"),
    text: z.string().min(1),
    origin: messageOriginSchema.optional(),
    // With `inline` set, an image also goes into the prompt itself; `reference` marks a Library item.
    attachments: z
      .array(
        attachmentSchema.extend({
          inline: z.literal(true).optional(),
          reference: z.literal(true).optional(),
        }),
      )
      .optional(),
  }),
  answerPermissionSchema.extend({ answeredBy: answeredBySchema.optional() }),
  answerQuestionSchema.extend({ answeredBy: answeredBySchema.optional() }),
  interruptSchema,
  // `idle` ends the session as finished rather than stopped by the user.
  // `unanswered` ends it as failed: it was sent a message and never began on it.
  z.object({
    type: z.literal("stop"),
    idle: z.literal(true).optional(),
    unanswered: z.literal(true).optional(),
  }),
]);
export type SessionCommand = z.infer<typeof sessionCommandSchema>;
