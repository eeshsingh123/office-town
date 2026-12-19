import { z } from "zod";
import { startTaskRequestSchema } from "./api.ts";
import { attachmentSchema } from "./attachments.ts";
import { deliverySchema } from "./destinations.ts";
import { environmentSpecSchema } from "./options.ts";
import { chiefTaskRequestSchema } from "./plans.ts";
import { departmentModelRequestSchema, startTeamTaskRequestSchema } from "./team.ts";

// Fill-ins older prompts may hold, still filled in; every run is given these anyway (D-143).
export const FILL_INS = {
  date: "{date}",
  lastResult: "{last result}",
  event: "{event}",
} as const;

// Chains past this many runs in a row stop (D-125).
export const CHAIN_DEPTH = 5;
export const RUNS_KEPT = 500;
// The most an automation's notes hold; the core refuses more (D-133).
export const NOTES_CHARS = 8_000;

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "A time such as 09:00");
const dateSchema = z.iso.date();

// Each preset keeps only its own details; the core turns it into a cron rule. Shortest repeat: 1 hour.
export const scheduleSchema = z.discriminatedUnion("repeat", [
  z.object({ repeat: z.literal("daily"), time: timeSchema }),
  z.object({ repeat: z.literal("weekdays"), time: timeSchema }),
  z.object({
    repeat: z.literal("weekly"),
    // 0 is Sunday.
    days: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    time: timeSchema,
  }),
  z.object({
    repeat: z.literal("monthly"),
    day: z.union([z.number().int().min(1).max(28), z.literal("last")]),
    time: timeSchema,
  }),
  z.object({
    repeat: z.literal("hours"),
    every: z.number().int().min(1).max(12),
    // The first run of each day; runs go on until `until`, else to the day's end.
    from: timeSchema,
    until: timeSchema.optional(),
  }),
  // A wall-clock date and time in the schedule's zone.
  z.object({ repeat: z.literal("once"), date: dateSchema, time: timeSchema }),
]);
export type Schedule = z.infer<typeof scheduleSchema>;

export const scheduleEndSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("never") }),
  z.object({ kind: z.literal("on"), date: dateSchema }),
  z.object({ kind: z.literal("after"), runs: z.number().int().min(1).max(1000) }),
]);
export type ScheduleEnd = z.infer<typeof scheduleEndSchema>;

// Shortest gap between two agent checks, and the one a new check starts with (D-128).
export const CHECK_MINUTES = { least: 15, first: 60 } as const;
// What one run gets at most; the rest wait for the next run (D-128).
export const EVENTS_A_RUN = 50;

// What starts a run from outside (D-128). Each kind is one source file in the core.
export const eventSourceSchema = z.discriminatedUnion("kind", [
  // A file lands in a folder. Files the automation's own agents wrote never count.
  z.object({
    kind: z.literal("folder"),
    path: z.string().trim().min(1),
    subfolders: z.boolean().default(true),
  }),
  // A short agent turn looks in one app and says what is new (D-144). Saved before the app was
  // named, a check reads only its words.
  z.object({
    kind: z.literal("check"),
    app: z.object({ key: z.string().min(1), name: z.string().min(1) }).optional(),
    look: z.string().trim().min(1).max(2_000),
    everyMinutes: z
      .number()
      .int()
      .min(CHECK_MINUTES.least)
      .max(24 * 60)
      .default(CHECK_MINUTES.first),
  }),
  // New issues or pull requests, read with the GitHub app's own key.
  z.object({
    kind: z.literal("github"),
    connectorId: z.string().min(1),
    repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/, "A repository such as owner/name"),
    watch: z.enum(["issues", "pulls", "both"]),
  }),
  // New posts in an RSS or Atom feed.
  z.object({ kind: z.literal("feed"), url: z.url({ protocol: /^https?$/ }) }),
]);
export type EventSourceConfig = z.infer<typeof eventSourceSchema>;
export type EventSourceKind = EventSourceConfig["kind"];

// Run now is an action, not a trigger. A chain is set only on the later automation (D-125).
export const triggerSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("schedule"),
    schedule: scheduleSchema,
    // IANA, such as "Europe/Berlin"; times show in the computer's own zone.
    timeZone: z.string().min(1),
    starts: dateSchema.optional(),
    ends: scheduleEndSchema.default({ kind: "never" }),
  }),
  z.object({
    kind: z.literal("after"),
    automationId: z.string().min(1),
    // "done": only when its run finished well; "any": however it ended.
    outcome: z.enum(["done", "any"]),
  }),
  z.object({ kind: z.literal("event"), source: eventSourceSchema }),
]);
export type Trigger = z.infer<typeof triggerSchema>;

// The New task it starts: a saved department (never one proposed anew), an assistant or the chief.
export const automationTaskSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("assistant"), request: startTaskRequestSchema }),
  z.object({
    kind: z.literal("department"),
    request: startTeamTaskRequestSchema.extend({
      team: z.object({
        departmentId: z.string().min(1),
        workspaceId: z.string().min(1).optional(),
      }),
    }),
  }),
  z.object({ kind: z.literal("chief"), request: chiefTaskRequestSchema }),
]);
export type AutomationTask = z.infer<typeof automationTaskSchema>;

// "ask": decisions wait in Needs you, as for any task. "auto": the run decides on its own, end to
// end (D-126). Permission asks follow the level either way.
export const decisionsSchema = z.enum(["ask", "auto"]);
export type Decisions = z.infer<typeof decisionsSchema>;

export const automationRulesSchema = z.object({
  decisions: decisionsSchema.default("ask"),
  // A run waits this long for a busy team, then is skipped.
  waitHours: z.number().int().min(1).max(12).default(2),
  // A run missed while Office Town was closed still runs if it is this recent; 0 never catches up.
  catchUpHours: z.number().int().min(0).max(48).default(12),
  // A run waiting on the user this long ends; null waits without limit (D-118).
  answerWithinHours: z.number().int().min(1).max(168).nullable().default(24),
  // Skip the run when its account is past this share of a window, where the provider shares limits.
  skipAbove: z.union([z.literal(0.7), z.literal(0.9)]).optional(),
  // Off: a finished run is Done, with no review.
  review: z.boolean().default(false),
  // Its result goes to the workspace's Library.
  saveResult: z.boolean().default(false),
  // Apps, by `appKeyOf`, whose changes go through without asking in its runs and checks, where
  // the app is on Ask me first. Read only still refuses; reads never ask (D-129).
  appsWithoutAsking: z.array(z.string().min(1)).max(100).optional(),
  // Destinations its results and alerts go to (D-130). Neither the drafter nor
  // `propose_schedule` sets it.
  sendTo: z.array(z.string().min(1)).max(10).optional(),
});
export type AutomationRules = z.infer<typeof automationRulesSchema>;

export const automationRequestSchema = z.object({
  name: z.string().trim().min(1).max(80),
  enabled: z.boolean().default(true),
  task: automationTaskSchema,
  trigger: triggerSchema,
  rules: automationRulesSchema,
});
export type AutomationRequest = z.input<typeof automationRequestSchema>;
export type AutomationFields = z.output<typeof automationRequestSchema>;

// What waits on the user, with the one button that fixes it. "model": its agents are saved on a
// model their AI app no longer offers, named here; Needs you asks for another (D-155).
export const automationPauseSchema = z.object({
  reason: z.string().min(1),
  fix: z.enum(["edit", "turn-on", "sign-in", "model"]),
  model: z
    .object({
      harness: z.string().min(1),
      environment: environmentSpecSchema,
      id: z.string().min(1),
    })
    .optional(),
});
export type AutomationPause = z.infer<typeof automationPauseSchema>;

// The answer to a "model" pause: every agent it runs on that is saved on the gone model moves to
// this one; it runs now, or at its next time (D-155).
export const automationModelRequestSchema = departmentModelRequestSchema.extend({
  runNow: z.boolean(),
});
export type AutomationModelRequest = z.infer<typeof automationModelRequestSchema>;

// Before its task exists a run is waiting or skipped; once it has one, the task's own status.
export const runStatusSchema = z.enum([
  "waiting",
  "skipped",
  "working",
  "queued",
  "needs",
  "review",
  "done",
  "failed",
  "stopped",
]);
export type RunStatus = z.infer<typeof runStatusSchema>;

export const automationRunSchema = z.object({
  id: z.string().min(1),
  automationId: z.string().min(1),
  number: z.number().int().positive(),
  // The slot it was due for: with the automation, its key, so it never fires twice (D-125).
  scheduledFor: z.iso.datetime(),
  by: z.enum(["schedule", "now", "chain", "event"]),
  status: runStatusSchema,
  // One plain sentence, only when something was not ordinary.
  reason: z.string().min(1).optional(),
  // Its agent said there was nothing new: no alert, no send, no review (D-131).
  quiet: z.literal(true).optional(),
  // Where its result went, and a send that failed.
  delivery: deliverySchema.optional(),
  // Runs missed while Office Town was closed, kept as this one record.
  missed: z.number().int().positive().optional(),
  // How many runs in a row led to this one, for a chain.
  depth: z.number().int().nonnegative(),
  // What started it, for a run started by events.
  events: z.number().int().positive().optional(),
  // A waiting run is skipped after this.
  waitUntil: z.iso.datetime().optional(),
  taskId: z.string().min(1).optional(),
  createdAt: z.iso.datetime(),
  endedAt: z.iso.datetime().optional(),
});
export type AutomationRun = z.infer<typeof automationRunSchema>;

export const automationRecordSchema = automationRequestSchema.extend({
  id: z.string().min(1),
  paused: automationPauseSchema.optional(),
  // Unset when off, paused, ended or chained.
  nextRunAt: z.iso.datetime().optional(),
  latestRun: automationRunSchema.optional(),
  // Failed runs in a row; three pause it.
  failures: z.number().int().nonnegative(),
  // Its source's last look, for a source that looks on its own: when, and how many were new.
  lastLook: z.object({ at: z.iso.datetime(), found: z.number().int().nonnegative() }).optional(),
  // The files every run sends, kept while it exists (D-125).
  files: z.array(attachmentSchema),
  // What its agents keep from run to run, given to each run as data (D-133).
  notes: z.string().max(NOTES_CHARS).optional(),
  // Sends that failed in a row, with the latest reason and place; three show a banner (D-130).
  sendFailures: z
    .object({
      count: z.number().int().positive(),
      reason: z.string().min(1),
      placeId: z.string().min(1).optional(),
    })
    .optional(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type AutomationRecord = z.infer<typeof automationRecordSchema>;

export const automationListSchema = z.object({ automations: z.array(automationRecordSchema) });
export type AutomationList = z.infer<typeof automationListSchema>;

export const notesRequestSchema = z.object({ notes: z.string().max(NOTES_CHARS) });
export type NotesRequest = z.infer<typeof notesRequestSchema>;

export const enabledRequestSchema = z.object({ enabled: z.boolean() });
export type EnabledRequest = z.infer<typeof enabledRequestSchema>;

export const runTabSchema = z.enum(["all", "finished", "failed", "skipped"]);
export type RunTab = z.infer<typeof runTabSchema>;

export const RUN_TAB_STATUSES: Record<Exclude<RunTab, "all">, readonly RunStatus[]> = {
  finished: ["review", "done"],
  failed: ["failed", "stopped"],
  skipped: ["skipped"],
};

export const runPageQuerySchema = z.object({
  tab: runTabSchema.default("all"),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  // The number of the last run on the page before.
  before: z.coerce.number().int().positive().optional(),
});
export type RunPageQuery = z.input<typeof runPageQuerySchema>;

// Newest first.
export const runPageSchema = z.object({
  runs: z.array(automationRunSchema),
  next: z.number().int().positive().optional(),
  counts: z.record(runTabSchema, z.number().int().nonnegative()),
});
export type RunPage = z.infer<typeof runPageSchema>;

// Read before saving: the next runs, and what Save would refuse or warn about.
export const automationPreviewRequestSchema = z.object({
  id: z.string().min(1).optional(),
  task: automationTaskSchema.optional(),
  trigger: triggerSchema,
});
export type AutomationPreviewRequest = z.input<typeof automationPreviewRequestSchema>;

export const automationPreviewSchema = z.object({
  nextRuns: z.array(z.iso.datetime()).max(7),
  // Save is refused: a chain that would loop or run too deep.
  problem: z.string().min(1).optional(),
  // Saving is allowed: "Same team and schedule as Weekly report".
  warning: z.string().min(1).optional(),
});
export type AutomationPreview = z.infer<typeof automationPreviewSchema>;

// The Describe box: the user's words drafted into every later step (D-125).
export const automationDraftSchema = z.object({
  name: z.string().trim().min(1),
  prompt: z.string().trim().min(1),
  // A department id, "assistant" or "chief".
  who: z.string().min(1),
  trigger: triggerSchema.optional(),
  rules: automationRulesSchema.partial().optional(),
});

export type AutomationDraft = z.infer<typeof automationDraftSchema>;

// What an agent check found (D-128): nothing, or new items, each with a key that stays the same
// when it is seen again, so it is never reported twice. The title and sender name it in a list.
export const foundItemSchema = z.object({
  key: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(200),
  from: z.string().trim().min(1).max(200).optional(),
  // When it arrived, as the app says; read loosely, only to show it.
  when: z.string().trim().max(60).optional(),
  text: z.string().trim().min(1).max(8_000),
});
export type FoundItem = z.infer<typeof foundItemSchema>;
export const checkFindingsSchema = z.object({
  found: z.boolean(),
  items: z.array(foundItemSchema).max(EVENTS_A_RUN).default([]),
});
export type CheckFindings = z.infer<typeof checkFindingsSchema>;

// Check now, before saving: one real look that starts no run (D-144).
export const checkTrialRequestSchema = z.object({
  // The name typed so far, so the check's task reads as this automation's.
  name: z.string().trim().max(80).optional(),
  task: automationTaskSchema,
  source: eventSourceSchema,
});
export type CheckTrialRequest = z.input<typeof checkTrialRequestSchema>;

export const checkTrialSchema = z.object({
  at: z.iso.datetime(),
  seconds: z.number().int().nonnegative(),
  items: z
    .array(foundItemSchema.omit({ when: true }).extend({ at: z.iso.datetime() }))
    .max(EVENTS_A_RUN),
});
export type CheckTrial = z.infer<typeof checkTrialSchema>;
export type TrialItem = CheckTrial["items"][number];

// Saving a new one: what Check now found is kept as already seen, or run at once; a suggestion it
// came from is answered (D-144, D-146).
export const newAutomationRequestSchema = automationRequestSchema.extend({
  seen: checkTrialSchema.pick({ at: true, items: true }).optional(),
  runSeen: z.boolean().optional(),
  suggestionId: z.string().min(1).optional(),
});
export type NewAutomationRequest = z.input<typeof newAutomationRequestSchema>;

// One thing a source found, with the run it went into (D-145).
// Running covers waiting to start; Not run is skipped, or found before saving.
export const foundStatusSchema = z.enum(["ran", "failed", "not-run", "running"]);
export type FoundStatus = z.infer<typeof foundStatusSchema>;

export const foundEntrySchema = z.object({
  key: z.string().min(1),
  title: z.string().min(1),
  from: z.string().min(1).optional(),
  at: z.iso.datetime(),
  status: foundStatusSchema,
  run: z
    .object({
      id: z.string().min(1),
      number: z.number().int().positive(),
      status: runStatusSchema,
      reason: z.string().min(1).optional(),
      taskId: z.string().min(1).optional(),
    })
    .optional(),
});
export type FoundEntry = z.infer<typeof foundEntrySchema>;

export const foundTabSchema = z.enum(["all", "ran", "failed", "not-run"]);
export type FoundTab = z.infer<typeof foundTabSchema>;

export const foundPageQuerySchema = z.object({
  tab: foundTabSchema.default("all"),
  text: z.string().trim().max(200).default(""),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  // How many to skip, for the page after.
  after: z.coerce.number().int().nonnegative().default(0),
});
export type FoundPageQuery = z.input<typeof foundPageQuerySchema>;

export const foundPageSchema = z.object({
  items: z.array(foundEntrySchema),
  next: z.number().int().positive().optional(),
  counts: z.record(foundTabSchema, z.number().int().nonnegative()),
});
export type FoundPage = z.infer<typeof foundPageSchema>;

// Retry or Run now on found things: one run with just them.
export const runFoundRequestSchema = z.object({
  keys: z.array(z.string().min(1)).min(1).max(EVENTS_A_RUN),
});
export type RunFoundRequest = z.infer<typeof runFoundRequestSchema>;

// A schedule an agent proposed, waiting in Needs you and on Automations until the user acts (D-146).
export const automationSuggestionSchema = z.object({
  id: z.string().min(1),
  agentId: z.string().min(1),
  taskId: z.string().min(1),
  why: z.string().min(1),
  automation: automationRequestSchema,
  createdAt: z.iso.datetime(),
});
export type AutomationSuggestion = z.infer<typeof automationSuggestionSchema>;

export const automationSuggestionListSchema = z.object({
  suggestions: z.array(automationSuggestionSchema),
});
export type AutomationSuggestionList = z.infer<typeof automationSuggestionListSchema>;
