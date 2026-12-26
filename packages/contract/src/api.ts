import { z } from "zod";
import { newAgentSchema, userProfileSchema } from "./agents.ts";
import { attachmentIdsSchema } from "./attachments.ts";
import { autonomySchema, everydayAutonomySchema } from "./autonomy.ts";
import { adapterCapabilitiesSchema } from "./capabilities.ts";
import { taskChecklistSchema } from "./checks.ts";
import { deliverySchema } from "./destinations.ts";
import { userRequestEventSchema } from "./events.ts";
import { suggestionRuleSchema } from "./feed.ts";
import { absolutePathSchema, environmentSpecSchema, sessionOptionsSchema } from "./options.ts";
import { roleSettingsSchema } from "./team.ts";
import { notificationsSchema, updateRoutesSchema } from "./unattended.ts";

// idle: none of the others, such as a team cut off by a restart. queued: a chief's goal behind another.
const taskStateSchema = z.enum(["queued", "working", "waiting", "idle", "ended"]);
export type TaskState = z.infer<typeof taskStateSchema>;

// Summed over the turns of a task's sessions on one harness.
const taskUsageSchema = z.object({
  harness: z.string().min(1),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  cachedInputTokens: z.number().int().nonnegative(),
});
export type TaskUsage = z.infer<typeof taskUsageSchema>;

// Its agents were stopped once an account passed 95% of a usage window, until the user resumes them.
const taskPauseSchema = z.object({
  accountId: z.string().min(1),
  // The window's own name, such as "5-hour".
  window: z.string().min(1),
  usedFraction: z.number().nonnegative(),
  resetsAt: z.iso.datetime().optional(),
  // When the user chose to resume it at the reset.
  resumeAt: z.iso.datetime().optional(),
  // Why it could not be resumed; it stays paused until the user tries again.
  problem: z.string().min(1).optional(),
});
export type TaskPause = z.infer<typeof taskPauseSchema>;

export const resumePausedRequestSchema = z.object({ at: z.iso.datetime().optional() });

// Who started a task. Missing on rows from before M12 means the user (D-125).
const taskOriginSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("you") }),
  z.object({
    kind: z.literal("automation"),
    automationId: z.string().min(1),
    runId: z.string().min(1),
    run: z.number().int().positive(),
    // As it was when the run started, so a deleted automation still names it.
    name: z.string().min(1),
    // The run decides on its own (D-126).
    auto: z.literal(true).optional(),
  }),
  // An agent check of an automation's source (D-128); it is deleted once it has answered.
  z.object({
    kind: z.literal("check"),
    automationId: z.string().min(1),
    name: z.string().min(1),
    // Its automation decides on its own (D-126).
    auto: z.literal(true).optional(),
  }),
]);
export type TaskOrigin = z.infer<typeof taskOriginSchema>;

export const taskRecordSchema = z.object({
  id: z.string().min(1),
  prompt: z.string(),
  createdAt: z.iso.datetime(),
  // Set on a team's task; `departmentId` once the team is approved.
  leadAgentId: z.string().min(1).optional(),
  departmentId: z.string().min(1).optional(),
  // Set on a group task: the agents picked to work under its lead.
  workerAgentIds: z.array(z.string().min(1)).optional(),
  // Set on a piece of a chief's plan.
  parentTaskId: z.string().min(1).optional(),
  // Where its agents work; a chief's goal has none.
  workspaceId: z.string().min(1).optional(),
  state: taskStateSchema,
  // Cleared when the finished goal is taken up again.
  reviewedAt: z.iso.datetime().optional(),
  paused: taskPauseSchema.optional(),
  // The lead's or solo agent's, for a check (D-73).
  checklist: taskChecklistSchema.optional(),
  // Written by a cheap model once the task starts; the prompt names the task until then.
  title: z.string().min(1).optional(),
  // Efficient mode: long conversations carry on in a new session with a handover (D-94).
  efficient: z.boolean().optional(),
  // Milestones: the team writes what the user will get and checks each part against it.
  milestones: z.boolean().optional(),
  // Progress updates: the agent that owns its Feed card writes what it found there (D-141).
  updates: z.boolean().optional(),
  // Send result to: its result goes to Settings' result places once it is done.
  sendResult: z.boolean().optional(),
  delivery: deliverySchema.optional(),
  usage: z.array(taskUsageSchema),
  origin: taskOriginSchema.optional(),
});
export type TaskRecord = z.infer<typeof taskRecordSchema>;

const sessionStatusSchema = z.enum([
  "starting",
  "running",
  "stopped",
  "exited",
  "failed",
  "interrupted",
]);
export type SessionStatus = z.infer<typeof sessionStatusSchema>;

export const sessionRecordSchema = z.object({
  id: z.string().min(1),
  taskId: z.string().min(1),
  agentId: z.string().min(1),
  options: sessionOptionsSchema,
  status: sessionStatusSchema,
  createdAt: z.iso.datetime(),
  harnessSessionId: z.string().min(1).optional(),
  resumedFrom: z.string().min(1).optional(),
  endedAt: z.iso.datetime().optional(),
});
export type SessionRecord = z.infer<typeof sessionRecordSchema>;

// Newest first. `next` is passed back as `before` for the next page.
export const sessionPageSchema = z.object({
  sessions: z.array(sessionRecordSchema),
  next: z.string().min(1).optional(),
});
export type SessionPage = z.infer<typeof sessionPageSchema>;

export const sessionPageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  before: z
    .string()
    .regex(/^[1-9]\d*$/)
    .optional(),
});

const taskSummarySchema = taskRecordSchema.extend({
  sessions: z.array(sessionRecordSchema),
});
export type TaskSummary = z.infer<typeof taskSummarySchema>;

// `next` is passed back as the cursor for the next page.
export const taskPageSchema = z.object({
  tasks: z.array(taskSummarySchema),
  next: z.string().min(1).optional(),
});
export type TaskPage = z.infer<typeof taskPageSchema>;

const taskTabSchema = z.enum(["all", "needs", "active", "review", "done", "ended"]);
export type TaskTab = z.infer<typeof taskTabSchema>;

const listParam = z
  .string()
  .optional()
  .transform((value) => (value === undefined || value === "" ? [] : value.split(",")));

// Without `ids`, the standing team: department members and the chief.
export const agentListQuerySchema = z.object({ ids: listParam });

// `teams` are "chief", "solo" or department ids; `from` and `before` bound when a task started.
// `textTeams` are the teams whose name, as the app shows it, holds `text`: a task of one matches.
export const taskSearchQuerySchema = z.object({
  text: z.string().default(""),
  textTeams: listParam,
  tab: taskTabSchema.default("all"),
  teams: listParam,
  workspaceId: z.string().min(1).optional(),
  // Started by: "you", or an automation's id.
  startedBy: z.string().min(1).optional(),
  from: z.iso.datetime().optional(),
  before: z.iso.datetime().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().min(1).optional(),
});
export type TaskSearch = z.output<typeof taskSearchQuerySchema>;

// Newest first. `counts` leave out tasks with an agent at work or a pause: the app follows those
// live and counts them itself. `teams` and `workspaceIds` are those any task has.
export const taskSearchResultSchema = z.object({
  tasks: z.array(taskSummarySchema),
  next: z.string().min(1).optional(),
  counts: z.record(taskTabSchema, z.number().int().nonnegative()),
  teams: z.array(z.string().min(1)),
  workspaceIds: z.array(z.string().min(1)),
  // The automations any task was started by, with the name each run kept.
  automations: z.array(z.object({ id: z.string().min(1), name: z.string().min(1) })),
});
export type TaskSearchResult = z.infer<typeof taskSearchResultSchema>;

export const taskDetailSchema = z.object({
  task: taskRecordSchema,
  sessions: z.array(sessionRecordSchema),
});
export type TaskDetail = z.infer<typeof taskDetailSchema>;

export const storeSizeSchema = z.object({
  databaseBytes: z.number().int().nonnegative(),
  resultBytes: z.number().int().nonnegative(),
  // The data folder on this computer, so the app can open it.
  folder: z.string().min(1).optional(),
});
export type StoreSize = z.infer<typeof storeSizeSchema>;

// A copy of the history. `beforeUpdate`: made when an update changed how it is stored.
export const backupSchema = z.object({
  name: z.string().min(1),
  createdAt: z.iso.datetime(),
  bytes: z.number().int().nonnegative(),
  beforeUpdate: z.boolean(),
});
export type Backup = z.infer<typeof backupSchema>;

export const backupListSchema = z.object({
  // Newest first.
  backups: z.array(backupSchema),
  // Why the last copy could not be made; `damaged` when the history itself is the reason.
  problem: z.object({ damaged: z.boolean(), message: z.string().min(1) }).optional(),
});
export type BackupList = z.infer<typeof backupListSchema>;

export const harnessDescriptionSchema = z.object({
  harness: z.string().min(1),
  name: z.string().min(1),
  capabilities: adapterCapabilitiesSchema,
  // What still loads in an isolated session, when isolation is partial.
  isolationNote: z.string().optional(),
  // Who makes the CLI, one line on what it is, and what the user needs to use it (D-76).
  maker: z.string().min(1),
  summary: z.string().min(1),
  needs: z.string().min(1),
  // How an account signs in: in the browser, with a key the CLI saves, or not at all.
  signIn: z.enum(["browser", "key", "none"]),
  // The user can add more accounts, each in a login folder of its own (D-61).
  manyAccounts: z.boolean(),
  // The vendor's page with the plan usage, for an app that shares none with other apps.
  usagePage: z.url().optional(),
});
export type HarnessDescription = z.infer<typeof harnessDescriptionSchema>;

// Whether a harness can run on this computer, for setup and Providers. Native only.
export const harnessStatusSchema = z.object({
  harness: z.string().min(1),
  installed: z.boolean(),
  // As the CLI reports it, once installed.
  version: z.string().optional(),
  // Unset when the harness needs no sign-in to run, or cannot say.
  signedIn: z.boolean().optional(),
  // The vendor's own install command for this computer, and its page.
  installCommand: z.string().optional(),
  installPage: z.string().optional(),
  // The app can run the vendor's installer here (D-75), with this program, such as npm.
  canInstall: z.boolean(),
  installWith: z.string().optional(),
  // What this computer lacks for the app to install it, such as Node.js.
  installNeeds: z.string().optional(),
});
export type HarnessStatus = z.infer<typeof harnessStatusSchema>;

// A vendor installer the app is running or ran from setup (D-75).
export const harnessInstallSchema = z.object({
  state: z.enum(["running", "done", "failed"]),
  // The installer's latest line of output, shown as its progress.
  line: z.string().optional(),
  message: z.string().optional(),
});
export type HarnessInstall = z.infer<typeof harnessInstallSchema>;

export const environmentListSchema = z.array(environmentSpecSchema);
export type EnvironmentList = z.infer<typeof environmentListSchema>;

// Folders: the user's own, used as they are. Scratch: each task gets a new folder inside the first.
// A Scratch task's own folder: the time it started and an id.
export const scratchTaskFolder = /^\d{4}-\d{2}-\d{2} \d{2}-\d{2} [0-9a-f]{8}$/;

const workspaceKindSchema = z.enum(["folders", "scratch"]);
export type WorkspaceKind = z.infer<typeof workspaceKindSchema>;

const folderAccessSchema = z.enum(["edit", "read"]);
export type FolderAccess = z.infer<typeof folderAccessSchema>;

const workspaceFolderSchema = z.object({
  path: absolutePathSchema,
  access: folderAccessSchema,
});
export type WorkspaceFolder = z.infer<typeof workspaceFolderSchema>;

// The first folder is where agents start, so they must be able to edit it.
export const workspaceRequestSchema = z.object({
  name: z.string().trim().min(1),
  kind: workspaceKindSchema,
  folders: z
    .array(workspaceFolderSchema)
    .min(1)
    .refine(
      (folders) => new Set(folders.map((folder) => folder.path)).size === folders.length,
      "Each folder may appear once",
    )
    .refine(
      (folders) => folders[0]?.access === "edit",
      "Agents must be able to edit the first folder",
    ),
});
export type WorkspaceRequest = z.infer<typeof workspaceRequestSchema>;

export const workspaceRecordSchema = workspaceRequestSchema.extend({
  id: z.string().min(1),
  createdAt: z.iso.datetime(),
  usedAt: z.iso.datetime(),
});
export type WorkspaceRecord = z.infer<typeof workspaceRecordSchema>;

// What uses a workspace now, read fresh on each request.
export const workspaceUsageSchema = z.object({
  workspaceId: z.string().min(1),
  departmentIds: z.array(z.string().min(1)),
  taskCount: z.number().int().nonnegative(),
  // Newest first, at most five.
  recentTasks: z.array(taskRecordSchema),
  // A Scratch workspace's first folder is made when a task needs it, so it is never listed.
  missingFolders: z.array(absolutePathSchema),
  // Of the first folder, when it is a git repository.
  branch: z.string().min(1).optional(),
  // Workers' own copies of the repository in its unfinished tasks.
  worktrees: z.array(
    z.object({
      agentId: z.string().min(1),
      taskId: z.string().min(1),
      branch: z.string().min(1).optional(),
    }),
  ),
});
export type WorkspaceUsage = z.infer<typeof workspaceUsageSchema>;

// In floor pixels.
export const roomPositionSchema = z.object({
  x: z.number().int().min(0).max(20_000),
  y: z.number().int().min(0).max(20_000),
});
export type RoomPosition = z.infer<typeof roomPositionSchema>;

export const onboardingSchema = z.object({
  setupDone: z.boolean().optional(),
  purpose: z.enum(["software", "business", "exploring"]).optional(),
  // Ids of the tutorials the user finished; kept, never shown.
  tutorialsDone: z.array(z.string().min(1)).optional(),
  // The date of the newest What's new entry the user has seen, as YYYY-MM-DD.
  whatsNewSeen: z.string().optional(),
  checklistHidden: z.boolean().optional(),
});
export type Onboarding = z.infer<typeof onboardingSchema>;

export const displaySchema = z.object({
  // Percent of the normal size.
  textSize: z.union([z.literal(100), z.literal(115), z.literal(130)]).optional(),
  moreContrast: z.boolean().optional(),
  lessMotion: z.boolean().optional(),
  // A screen reader reads out each new request.
  announceRequests: z.boolean().optional(),
});
export type Display = z.infer<typeof displaySchema>;

export const settingsSchema = z.object({
  chiefAgentId: z.string().min(1).optional(),
  you: userProfileSchema.optional(),
  // By department id, or "chief"; a room not listed is placed automatically.
  roomPositions: z.record(z.string(), roomPositionSchema).optional(),
  onboarding: onboardingSchema.optional(),
  display: displaySchema.optional(),
  // Accounts the app saw sign in, on a harness that cannot say whether it is signed in (D-76).
  signedInAccounts: z.array(z.string().min(1)).optional(),
  // Tasks without a department start with these unless the user picks otherwise (D-94).
  efficientByDefault: z.boolean().optional(),
  milestonesByDefault: z.boolean().optional(),
  // What checks milestones; unset is the lead's own model.
  checker: roleSettingsSchema.optional(),
  // A task in Efficient mode starts with updates off all the same (D-141).
  updatesByDefault: z.boolean().optional(),
  // The level new tasks, teams and departments start at; unset is Auto (D-111).
  autonomyByDefault: everydayAutonomySchema.optional(),
  // Which notices the core makes (D-124).
  notifications: notificationsSchema.optional(),
  // The connected places each alert also goes to, and where results go when a task asks.
  updateRoutes: updateRoutesSchema.optional(),
  resultPlaces: z.array(z.string().min(1)).max(20).optional(),
  // When the user closed Home's card of stopped tasks; it shows again for work cut off after.
  stoppedCardClosedAt: z.iso.datetime().optional(),
  // Open at login was offered once, when the first automation was saved.
  loginOffered: z.boolean().optional(),
  // The newest post the user has seen in Feed (D-137).
  feedSeenAt: z.iso.datetime().optional(),
  // Suggested posts; unset is on (D-139).
  suggestions: z.boolean().optional(),
  // A rule the user asked to hear less from stays quiet until then.
  suggestionsQuietUntil: z.partialRecord(suggestionRuleSchema, z.iso.datetime()).optional(),
});
export type Settings = z.infer<typeof settingsSchema>;

// No folders are passed: an agent works in a saved workspace.
export const startTaskRequestSchema = z.object({
  prompt: z.string().min(1),
  agent: newAgentSchema,
  autonomy: autonomySchema,
  workspaceId: z.string().min(1),
  attachments: attachmentIdsSchema.optional(),
  // Without them, the app's defaults.
  efficient: z.boolean().optional(),
  milestones: z.boolean().optional(),
  updates: z.boolean().optional(),
  sendResult: z.boolean().optional(),
});
export type StartTaskRequest = z.infer<typeof startTaskRequestSchema>;

// Any of them. Efficient is taken at each size check, Milestones at each agent's next start,
// Progress updates off at once and on at the next start, Send result when the task ends.
export const taskModeRequestSchema = z
  .object({
    efficient: z.boolean().optional(),
    milestones: z.boolean().optional(),
    updates: z.boolean().optional(),
    sendResult: z.boolean().optional(),
  })
  .refine((mode) => Object.values(mode).some((on) => on !== undefined), "Nothing to change");
export type TaskModeRequest = z.infer<typeof taskModeRequestSchema>;

// Settings' defaults for new tasks: the task options and the permission level.
export const taskDefaultsRequestSchema = z
  .object({
    efficient: z.boolean().optional(),
    milestones: z.boolean().optional(),
    updates: z.boolean().optional(),
    autonomy: everydayAutonomySchema.optional(),
  })
  .refine(
    (defaults) => Object.values(defaults).some((value) => value !== undefined),
    "Nothing to change",
  );
export type TaskDefaultsRequest = z.infer<typeof taskDefaultsRequestSchema>;

// Without settings, milestones are checked on the lead's own model.
export const checkerRequestSchema = z.object({ settings: roleSettingsSchema.optional() });

export const resumeSessionRequestSchema = z.object({
  prompt: z.string().min(1),
  attachments: attachmentIdsSchema.optional(),
});

// `active=true` lists every running task on one page; a resumed old task can be far down the list.
export const taskListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().min(1).optional(),
  active: z.stringbool().default(false),
});

// With no `after` or `Last-Event-ID`, only new events. `follow=false` replays from 0 and ends.
export const eventStreamQuerySchema = z.object({
  after: z.coerce.number().int().nonnegative().optional(),
  session: z.string().min(1).optional(),
  follow: z.stringbool().default(true),
});

const pendingRequestSchema = z.object({
  position: z.number().int().positive(),
  taskId: z.string().min(1),
  event: userRequestEventSchema,
});
export type PendingRequest = z.infer<typeof pendingRequestSchema>;

// Oldest first. A stream opened from `position` misses and repeats nothing.
export const pendingRequestListSchema = z.object({
  requests: z.array(pendingRequestSchema),
  position: z.number().int().nonnegative(),
});
export type PendingRequestList = z.infer<typeof pendingRequestListSchema>;

// Approve all or Reject all in Needs you (D-57): approvals only, each answered with its "once"
// option. A request already answered, or whose agent has ended, is skipped.
export const answerPermissionsRequestSchema = z.object({
  decision: z.enum(["allow", "reject"]),
  requests: z
    .array(z.object({ sessionId: z.string().min(1), requestId: z.string().min(1) }))
    .min(1)
    .max(1000),
});
export type AnswerPermissionsRequest = z.infer<typeof answerPermissionsRequestSchema>;

export const answerPermissionsResultSchema = z.object({
  answered: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
});
export type AnswerPermissionsResult = z.infer<typeof answerPermissionsResultSchema>;

export const apiErrorSchema = z.object({
  error: z.enum([
    "invalid_request",
    "unauthorized",
    "not_found",
    "conflict",
    "too_large",
    "harness_failed",
    "internal",
  ]),
  message: z.string(),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

export const coreReadySchema = z.object({ url: z.url(), token: z.string().min(1) });
export type CoreReady = z.infer<typeof coreReadySchema>;

// Printed instead when the saved history is damaged, with when its newest good copy was made. The
// core then ends, and is started again with the user's choice.
export const coreDamagedSchema = z.object({
  damaged: z.object({ copyAt: z.iso.datetime().optional() }),
});

export type CoreDamaged = z.infer<typeof coreDamagedSchema>;

// How the core ends when it only has to start again, such as to open a restored copy.
export const RESTART_EXIT_CODE = 75;
