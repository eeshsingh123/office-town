import { z } from "zod";

// What an agent asked and what the user answered, in plain lines, kept per task (D-148).
export const EXCHANGE_LINES = 4;
export const EXCHANGE_CHARS = 280;

export const exchangeLineSchema = z.object({
  asked: z.string().min(1).max(EXCHANGE_CHARS),
  answer: z.string().min(1).max(EXCHANGE_CHARS),
});
export type ExchangeLine = z.infer<typeof exchangeLineSchema>;

export const exchangeSchema = z.array(exchangeLineSchema).min(1).max(EXCHANGE_LINES);
export type Exchange = z.infer<typeof exchangeSchema>;

// Needs you's tabs: plans, teams, checklists and stops are decisions.
export const answeredTypeSchema = z.enum(["decisions", "question", "approval"]);
export type AnsweredType = z.infer<typeof answeredTypeSchema>;

export const answeredRequestSchema = z.object({
  id: z.string().min(1),
  taskId: z.string().min(1),
  sessionId: z.string().min(1),
  agentId: z.string().min(1),
  requestId: z.string().min(1),
  type: answeredTypeSchema,
  // What the agent did, after its name: "asked a question".
  want: z.string().min(1),
  exchange: exchangeSchema,
  // Lines past the exchange's cap, such as a sixth question.
  more: z.number().int().min(1).optional(),
  askedAt: z.iso.datetime(),
  answeredAt: z.iso.datetime(),
});
export type AnsweredRequest = z.infer<typeof answeredRequestSchema>;

export const ANSWERED_PAGE = 30;

export const answeredQuerySchema = z.object({
  // The last one of the page before.
  before: z.string().min(1).optional(),
  type: answeredTypeSchema.optional(),
  search: z.string().trim().min(1).max(200).optional(),
});
export type AnsweredQuery = z.infer<typeof answeredQuerySchema>;

export const answeredPageSchema = z.object({
  items: z.array(answeredRequestSchema),
  more: z.boolean(),
});
export type AnsweredPage = z.infer<typeof answeredPageSchema>;
