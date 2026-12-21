import { z } from "zod";
import { agentSettingsSchema, displayNameSchema, newAgentSchema } from "./agents.ts";
import { attachmentIdsSchema } from "./attachments.ts";
import { autonomySchema } from "./autonomy.ts";
import { sendBackSchema } from "./milestones.ts";
import { absolutePathSchema } from "./options.ts";

// Its level is its department's.
export const roleSettingsSchema = agentSettingsSchema.omit({ instructions: true, autonomy: true });
export type RoleSettings = z.infer<typeof roleSettingsSchema>;

// A kept member names its agent; a new one starts from a profile or its own settings.
const teamRoleSchema = z
  .object({
    role: z.string().trim().min(1),
    // A new member's display name; absent takes the role (D-164).
    name: displayNameSchema.optional(),
    purpose: z.string().trim(),
    // Its section of the department; absent means ungrouped (D-156).
    group: z.string().trim().min(1).optional(),
    agentId: z.string().min(1).optional(),
    profileId: z.string().min(1).optional(),
    settings: roleSettingsSchema.optional(),
    // Given: replaces the member's own notes. Absent: a kept member keeps them.
    instructions: z.string().optional(),
  })
  .refine(
    (role) =>
      role.agentId !== undefined || role.profileId !== undefined || role.settings !== undefined,
    "A role needs a profile or settings of its own",
  );
export type TeamRole = z.infer<typeof teamRoleSchema>;

// How the lead is named and briefed; how it is made comes with the department request.
const leadRoleSchema = z.object({
  role: z.string().trim().min(1),
  // A new lead's display name; absent is the department's name and "Lead" (D-164).
  name: displayNameSchema.optional(),
  purpose: z.string().trim(),
  instructions: z.string().optional(),
  settings: roleSettingsSchema.optional(),
});
export type LeadRole = z.infer<typeof leadRoleSchema>;

// The lead is fixed and never one of the roles.
export const teamSchema = z.object({
  name: z.string().trim().min(1),
  roles: z.array(teamRoleSchema),
  lead: leadRoleSchema.optional(),
});
export type Team = z.infer<typeof teamSchema>;

export const departmentRecordSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  // The default; goals run here unless they name another of `workspaceIds`.
  workspaceId: z.string().min(1),
  // Every workspace the department may work in, the default first.
  workspaceIds: z.array(z.string().min(1)).min(1),
  autonomy: autonomySchema,
  leadAgentId: z.string().min(1),
  // In a git workspace, each worker gets its own worktree and branch, which the lead merges.
  branchPerWorker: z.boolean(),
  // The lead commits, pushes and opens pull requests through the user's own git and gh logins.
  codeFlow: z.boolean(),
  // Every member reads these before each task.
  rules: z.string().optional(),
  // What it is for, in one line; the chief reads it when it plans.
  purpose: z.string().optional(),
  createdAt: z.iso.datetime(),
});
export type DepartmentRecord = z.infer<typeof departmentRecordSchema>;

// One AI app, model and thinking level for every member.
export const departmentModelRequestSchema = agentSettingsSchema.pick({
  harness: true,
  model: true,
  effort: true,
});
export type DepartmentModelRequest = z.infer<typeof departmentModelRequestSchema>;

export const departmentSettingsSchema = departmentRecordSchema.pick({
  name: true,
  workspaceIds: true,
  autonomy: true,
  branchPerWorker: true,
  codeFlow: true,
  rules: true,
  purpose: true,
});
export type DepartmentSettings = z.infer<typeof departmentSettingsSchema>;

export const newDepartmentRequestSchema = z.object({
  team: teamSchema,
  // The default first.
  workspaceIds: z.array(z.string().min(1)).min(1),
  autonomy: autonomySchema,
  lead: newAgentSchema,
  purpose: z.string().trim().optional(),
  rules: z.string().optional(),
});
export type NewDepartmentRequest = z.infer<typeof newDepartmentRequestSchema>;

// A saved department, a new lead who first proposes its team, or agents picked together for
// this one task: a lead and the workers it hands work to.
export const startTeamTaskRequestSchema = z.object({
  goal: z.string().min(1),
  attachments: attachmentIdsSchema.optional(),
  // Without them, the app's defaults.
  efficient: z.boolean().optional(),
  milestones: z.boolean().optional(),
  updates: z.boolean().optional(),
  sendResult: z.boolean().optional(),
  team: z.union([
    // Without a workspace, the department's default.
    z.object({ departmentId: z.string().min(1), workspaceId: z.string().min(1).optional() }),
    z.object({ lead: newAgentSchema, workspaceId: z.string().min(1), autonomy: autonomySchema }),
    z.object({
      leadAgentId: z.string().min(1),
      workerAgentIds: z.array(z.string().min(1)).min(1),
      workspaceId: z.string().min(1),
    }),
  ]),
});
export type StartTeamTaskRequest = z.infer<typeof startTeamTaskRequestSchema>;

export const delegationRecordSchema = z.object({
  id: z.string().min(1),
  taskId: z.string().min(1),
  workerAgentId: z.string().min(1),
  workerSessionId: z.string().min(1),
  brief: z.string(),
  status: z.enum(["working", "done", "failed", "stopped", "interrupted"]),
  result: z.string().optional(),
  // A few words the lead named the part with.
  title: z.string().min(1).optional(),
  // Each time the lead sent it back with milestones not met, oldest first.
  sendBacks: z.array(sendBackSchema).optional(),
  // Raised when the user allows another send-back; SEND_BACK_LIMIT without it.
  sendBackLimit: z.number().int().positive().optional(),
  // Done with every milestone met, so no one had to accept it: a notice until the user has seen it.
  accepted: z.enum(["new", "seen"]).optional(),
  createdAt: z.iso.datetime(),
  endedAt: z.iso.datetime().optional(),
});
export type DelegationRecord = z.infer<typeof delegationRecordSchema>;

export const continueTaskRequestSchema = z.object({
  prompt: z.string().trim().optional(),
  attachments: attachmentIdsSchema.optional(),
});

export const proposalPlaceSchema = z.object({
  workspaceName: z.string().min(1),
  folders: z.array(absolutePathSchema).min(1),
  autonomy: autonomySchema,
});
export type ProposalPlace = z.infer<typeof proposalPlaceSchema>;
