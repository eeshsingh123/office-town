import { z } from "zod";
import { displayNameSchema } from "./agents.ts";
import { automationDraftSchema } from "./automations.ts";
import { roleSettingsSchema } from "./team.ts";

// A team or a chief written from the user's own words; nothing is saved until the user creates it.
const draftPersonSchema = z.object({
  role: z.string().trim().min(1),
  // What a new person is called, such as "Hazel Harbor": picked by the core, or typed (D-170).
  name: displayNameSchema.optional(),
  purpose: z.string().trim(),
  instructions: z.string(),
  settings: roleSettingsSchema,
  // A section of the team, such as "Engineering"; the lead still hands out all work (D-156).
  group: z.string().trim().min(1).optional(),
  // A member the department already has.
  agentId: z.string().min(1).optional(),
  // The user did not name its model.
  modelGuessed: z.boolean().optional(),
});
export type DraftPerson = z.infer<typeof draftPersonSchema>;

const departmentDraftSchema = z.object({
  // Set when the draft changes a department that exists.
  departmentId: z.string().min(1).optional(),
  name: z.string().trim().min(1),
  purpose: z.string().trim(),
  rules: z.string(),
  lead: draftPersonSchema,
  members: z.array(draftPersonSchema),
});
export type DepartmentDraft = z.infer<typeof departmentDraftSchema>;

const chiefDraftSchema = z.object({
  name: z.string().trim().min(1),
  rules: z.string(),
  settings: roleSettingsSchema,
  modelGuessed: z.boolean().optional(),
});

// Asked only when the answer would change the draft.
const draftQuestionSchema = z.object({
  question: z.string().trim().min(1),
  options: z.array(z.string().trim().min(1)).max(4),
});
export type DraftQuestion = z.infer<typeof draftQuestionSchema>;

// Why the drafter made a change, by the role it touched. The app works out the changes itself by
// comparing versions; the model only says why (D-158).
const draftReasonSchema = z.object({
  role: z.string().trim().min(1),
  reason: z.string().trim().min(1),
});
export type DraftReason = z.infer<typeof draftReasonSchema>;

const draftRequestShape = {
  // What the user said, in order: the description, then answers and changes.
  notes: z.array(z.string().trim().min(1)).min(1),
  // The first `applied` notes are already in the current draft and are only background; the rest
  // are this request. Absent: only the last note is new (D-157).
  applied: z.number().int().min(0).optional(),
  drafter: roleSettingsSchema,
  // Chosen by the app, to follow this draft's progress and stop it (D-156).
  draftId: z.string().min(1).optional(),
};

const draftReplyShape = {
  questions: z.array(draftQuestionSchema),
  // Things the user may have missed, each a change they can ask for in one click.
  suggestions: z.array(z.string().trim().min(1)),
};

export const departmentDraftRequestSchema = z.object({
  ...draftRequestShape,
  current: z.array(departmentDraftSchema).optional(),
  // The version before the current one, so "undo that" in words can be done.
  previous: z.array(departmentDraftSchema).optional(),
  // Its team is the starting draft when there is no current one.
  departmentId: z.string().min(1).optional(),
  // A team of more than 5 stops after its groups and roles, for the user to check (D-157).
  outline: z.boolean().optional(),
});
export type DepartmentDraftRequest = z.infer<typeof departmentDraftRequestSchema>;

export const departmentDraftReplySchema = z.object({
  ...draftReplyShape,
  departments: z.array(departmentDraftSchema),
  reasons: z.array(draftReasonSchema).optional(),
  // Groups and roles only: instructions are written once the user continues.
  outline: z.boolean().optional(),
});
export type DepartmentDraftReply = z.infer<typeof departmentDraftReplySchema>;

export const chiefDraftRequestSchema = z.object({
  ...draftRequestShape,
  current: chiefDraftSchema.optional(),
});
export type ChiefDraftRequest = z.infer<typeof chiefDraftRequestSchema>;

export const chiefDraftReplySchema = z.object({
  ...draftReplyShape,
  chief: chiefDraftSchema.optional(),
});
export type ChiefDraftReply = z.infer<typeof chiefDraftReplySchema>;

export const automationDraftRequestSchema = z.object({
  ...draftRequestShape,
  current: automationDraftSchema.optional(),
  // The computer's own, for the times the user names.
  timeZone: z.string().min(1),
});
export type AutomationDraftRequest = z.infer<typeof automationDraftRequestSchema>;

export const automationDraftReplySchema = z.object({
  ...draftReplyShape,
  automation: automationDraftSchema.optional(),
});
export type AutomationDraftReply = z.infer<typeof automationDraftReplySchema>;

// One step of a draft as it is written; `detail` says what that step settled.
const draftStepSchema = z.object({
  title: z.string().min(1),
  detail: z.string().optional(),
  state: z.enum(["done", "now", "todo"]),
});
export type DraftStep = z.infer<typeof draftStepSchema>;

// Sent live while a draft is written, never stored (D-156).
export const draftProgressSchema = z.object({
  draftId: z.string().min(1),
  steps: z.array(draftStepSchema),
  // The model's own thinking so far, shown only when the user asks.
  thinking: z.string(),
});
export type DraftProgress = z.infer<typeof draftProgressSchema>;

// What a text being improved is for; each kind tells the model who reads it.
export const improveKinds = ["describe", "instructions", "rules", "task"] as const;
export type ImproveKind = (typeof improveKinds)[number];

// The user's own text made clearer, as a suggestion they take or leave.
export const improveTextRequestSchema = z.object({
  text: z.string().trim().min(1).max(20_000),
  kind: z.enum(improveKinds),
  drafter: roleSettingsSchema,
  draftId: z.string().min(1),
  // What the field belongs to, such as the department and the person's role.
  context: z.string().trim().max(2_000).optional(),
  // The user's answers to the questions the last run asked.
  answers: z.array(z.string().trim().min(1)).optional(),
});
export type ImproveTextRequest = z.infer<typeof improveTextRequestSchema>;

export const improveTextReplySchema = z.object({
  text: z.string(),
  questions: z.array(draftQuestionSchema),
  // What it added that the user had not written, in a few words each (D-164).
  added: z.array(z.string()).default([]),
});
export type ImproveTextReply = z.infer<typeof improveTextReplySchema>;
