import { z } from "zod";
import { attachmentIdsSchema } from "./attachments.ts";
import { autonomySchema } from "./autonomy.ts";
import { environmentSpecSchema, harnessSettingSchema } from "./options.ts";

// Each keeps white text readable on top of it, in both themes.
// In hue order. Twelve, not more: faces and chips draw each at one lightness and low chroma
// (D-166), where closer hues stop looking different. Each keeps text at 6.3:1 or more (D-170).
export const agentColours = [
  { value: "#A24F4E", label: "Red" },
  { value: "#B5602B", label: "Clay" },
  { value: "#8A5A2B", label: "Brown" },
  { value: "#866700", label: "Gold" },
  { value: "#5E7A2F", label: "Olive" },
  { value: "#2F7565", label: "Green" },
  { value: "#007B93", label: "Teal" },
  { value: "#3A6EA5", label: "Blue" },
  { value: "#4F5D75", label: "Slate" },
  { value: "#6553AE", label: "Violet" },
  { value: "#895591", label: "Plum" },
  { value: "#A2456E", label: "Rose" },
] as const;

// One of the twelve, or any colour the user picks: faces and chips set their own lightness, so a
// picked colour reads in both themes too.
const agentColourSchema = z.string().regex(/^#[0-9A-F]{6}$/);
export type AgentColour = z.infer<typeof agentColourSchema>;

// A handle such as "@kai": unique, never changes on its own, and what a lead names a worker by.
export const agentNameSchema = z
  .string()
  .regex(
    /^@[a-z0-9][a-z0-9-]{0,31}$/,
    'Must start with "@" and contain only lowercase letters, digits and hyphens',
  );

// What people see, such as "Kai" or "Ben Smith"; two agents may share one.
export const displayNameSchema = z.string().trim().min(1).max(40);

type Named = { name: string; displayName?: string | undefined };

// The display name, or one read from the handle: "@kai-0427" is "Kai", "@ben-smith" "Ben Smith".
export function shownName(agent: Named): string {
  if (agent.displayName !== undefined) return agent.displayName;
  const words = agent.name.replace(/^@/, "").replace(/-\d+$/, "").split("-").filter(Boolean);
  return words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ") || agent.name;
}

// The agent a lead or the user named: by handle first, else by a display name only one agent has.
export function findNamed<T extends Named>(agents: readonly T[], said: string): T | undefined {
  const exact = agents.find((agent) => agent.name === said);
  if (exact !== undefined) return exact;
  const wanted = said.trim().toLowerCase();
  const named = agents.filter((agent) => shownName(agent).toLowerCase() === wanted);
  return named.length === 1 ? named[0] : undefined;
}

export const agentSettingsSchema = z.object({
  harness: z.string().min(1),
  environment: environmentSpecSchema,
  model: harnessSettingSchema.optional(),
  effort: harnessSettingSchema.optional(),
  instructions: z.string().optional(),
  // Absent: the account with the most room on its harness when a session starts (D-61).
  accountId: z.string().min(1).optional(),
  // Lowers the level the agent works at, never raises it.
  autonomy: autonomySchema.optional(),
});
export type AgentSettings = z.infer<typeof agentSettingsSchema>;

// One made from a template keeps a copy of it; `profileId` only says which template (D-55).
export const agentRecordSchema = z.object({
  id: z.string().min(1),
  name: agentNameSchema,
  // Unset on agents made before display names: `shownName` reads one from the handle.
  displayName: displayNameSchema.optional(),
  colour: agentColourSchema,
  role: z.string().optional(),
  // What it does in its department, in a few words.
  purpose: z.string().optional(),
  departmentId: z.string().min(1).optional(),
  // Its section of the department, such as "Engineering"; none means ungrouped (D-156).
  group: z.string().optional(),
  // The level it works at when it has no department, such as a solo agent's.
  autonomy: autonomySchema.optional(),
  // Not a member of any team, and gone once it answers.
  guest: z.literal(true).optional(),
  profileId: z.string().min(1).optional(),
  settings: agentSettingsSchema,
  createdAt: z.iso.datetime(),
});
export type AgentRecord = z.infer<typeof agentRecordSchema>;

// `taskId` sends it to the agent in that goal, such as a follow-up; else to its latest.
export const agentMessageRequestSchema = z.object({
  text: z.string().trim().min(1),
  taskId: z.string().min(1).optional(),
  attachments: attachmentIdsSchema.optional(),
});

// The display name changes in place; the handle only when the user asks for it.
export const renameAgentRequestSchema = z
  .object({ displayName: displayNameSchema.optional(), name: agentNameSchema.optional() })
  .refine((change) => change.displayName !== undefined || change.name !== undefined, {
    message: "Give a display name or a handle",
  });
export type RenameAgentRequest = z.infer<typeof renameAgentRequestSchema>;

export const profileRequestSchema = z.object({
  name: z.string().trim().min(1),
  // What agents made from it do, in a few words.
  role: z.string().trim(),
  colour: agentColourSchema,
  settings: agentSettingsSchema,
});
export type ProfileRequest = z.infer<typeof profileRequestSchema>;

export const profileRecordSchema = profileRequestSchema.extend({
  id: z.string().min(1),
  createdAt: z.iso.datetime(),
});
export type ProfileRecord = z.infer<typeof profileRecordSchema>;

// How many agents were made from each template, by its id; guests called in once do not count.
export const profileUsesSchema = z.record(z.string().min(1), z.number().int().positive());
export type ProfileUses = z.infer<typeof profileUsesSchema>;

// From a template, or from settings of its own; a filled-in template keeps its id to count its uses.
// The settings variant comes first, so a filled-in template keeps its settings.
export const newAgentSchema = z.union([
  z.object({ settings: agentSettingsSchema, profileId: z.string().min(1).optional() }),
  z.object({ profileId: z.string().min(1) }),
]);
export type NewAgent = z.infer<typeof newAgentSchema>;

// What the user can change on an agent's own profile; its name changes through a rename.
export const agentProfileRequestSchema = z.object({
  colour: agentColourSchema,
  purpose: z.string().trim(),
  settings: agentSettingsSchema,
  // The level of an agent with no department; left out, it stays as it is.
  autonomy: autonomySchema.optional(),
});
export type AgentProfileRequest = z.infer<typeof agentProfileRequestSchema>;

// The person using the app. Every agent reads who they are and how they like answers (D-55).
export const userProfileSchema = z.object({
  name: z.string().trim().max(60),
  colour: agentColourSchema,
  about: z.string(),
  // Quick picks such as "Explain the why", then the user's own words.
  answerStyle: z.array(z.string().trim().min(1)),
  answerNotes: z.string(),
});
export type UserProfile = z.infer<typeof userProfileSchema>;
