import { z } from "zod";

// One thing to try, with what the checker found the last time it was tried.
export const milestoneCheckSchema = z.object({
  text: z.string().trim().min(1),
  outcome: z.enum(["pass", "fail", "not_run"]).optional(),
  // What the checker did and saw.
  note: z.string().optional(),
});
export type MilestoneCheck = z.infer<typeof milestoneCheckSchema>;

// A change the user made, on its way to the agent that owns the list (D-77, D-83).
const milestoneDeliverySchema = z.object({
  agentId: z.string().min(1),
  state: z.enum(["telling", "taken"]),
});
export type MilestoneDelivery = z.infer<typeof milestoneDeliverySchema>;

// A point where something real can be tried. The list is the task's one plan, in order.
export const milestoneRecordSchema = z.object({
  id: z.string().min(1),
  taskId: z.string().min(1),
  // What agents call it, such as "M3": unique in its task, and it stays when the order changes.
  key: z.string().min(1),
  position: z.number(),
  outcome: z.string().trim().min(1),
  checks: z.array(milestoneCheckSchema),
  status: z.enum(["not_started", "met", "not_met"]),
  // A checker has it, or it waits in line for one.
  checking: z.literal(true).optional(),
  // Its check was cut off, such as by a restart, and its agent has yet to hear that.
  cutOff: z.literal(true).optional(),
  // How many checks it did not pass.
  rounds: z.number().int().nonnegative(),
  // The user wants to try it before the team goes on.
  waitForUser: z.literal(true).optional(),
  // Why it was accepted without passing, or an older report.
  proof: z.string().optional(),
  // The agent that checked it, or "user".
  reportedBy: z.string().min(1).optional(),
  origin: z.enum(["agent", "user"]),
  // An agent's id, or "user", for the last change after it was written.
  changedBy: z.string().min(1).optional(),
  delivery: milestoneDeliverySchema.optional(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type MilestoneRecord = z.infer<typeof milestoneRecordSchema>;

export const newMilestoneRequestSchema = z.object({ outcome: z.string().trim().min(1) });

export const milestoneEditRequestSchema = z
  .object({
    outcome: z.string().trim().min(1),
    checks: z.array(z.string().trim().min(1)),
    waitForUser: z.boolean(),
  })
  .partial();
export type MilestoneEdit = z.infer<typeof milestoneEditRequestSchema>;

// Steps are the agent's own list, kept in its AI app, so the user asks for a change.
export const stepRequestSchema = z.object({
  agentId: z.string().min(1),
  change: z.enum(["add", "remove"]),
  step: z.string().trim().min(1),
});
export type StepRequest = z.infer<typeof stepRequestSchema>;

// Checks a milestone may fail before the user decides.
export const CHECK_ROUNDS = 2;

// The user decides next: it failed its last round, or it passed and they want to try it.
export function awaitsUser(milestone: MilestoneRecord): boolean {
  const { status, checking, proof, rounds, waitForUser, checks } = milestone;
  if (status === "met" || checking || proof !== undefined) return false;
  if (rounds >= CHECK_ROUNDS) return true;
  const passed = checks.length > 0 && checks.every(({ outcome }) => outcome === "pass");
  return waitForUser === true && passed;
}
