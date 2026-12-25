import type {
  Account,
  AccountLimits,
  AgentColour,
  AgentRecord,
  AgentSettings,
  Attachment,
  Audience,
  Autonomy,
  Change,
  CheckRecord,
  ConnectorActivity,
  ConnectorActivityQuery,
  ConnectorCall,
  ConnectorCallOutcome,
  ConnectorPermission,
  ConnectorRecord,
  ConnectorSetup,
  ConnectorStatus,
  DelegationRecord,
  Delivery,
  DepartmentRecord,
  DepartmentSettings,
  EnvironmentSpec,
  LibraryAudience,
  LibraryItem,
  LibraryItemChange,
  MilestoneDelivery,
  MilestoneRecord,
  OutputRecord,
  OutputTarget,
  PendingRequestList,
  PlanPiece,
  ProfileRecord,
  ProfileRequest,
  ProfileUses,
  RenameAgentRequest,
  ReviewerRecord,
  ReviewerRequest,
  SendBack,
  SessionEvent,
  SessionOptions,
  SessionPage,
  SessionRecord,
  Settings,
  StoreSize,
  TaskChecklist,
  TaskModelUsage,
  TaskOrigin,
  TaskPage,
  TaskPause,
  TaskRecord,
  TaskSearch,
  TaskSearchResult,
  TaskState,
  TaskSummary,
  TokenUsage,
  WorkspaceRecord,
  WorkspaceRequest,
} from "@office-town/contract";
import type { AnsweredStore } from "./answered-store.ts";
import type { AutomationEventsStore } from "./automation-events-store.ts";
import type { AutomationsStore } from "./automations-store.ts";
import type { DestinationsStore } from "./destinations-store.ts";
import type { FeedStore } from "./feed-store.ts";
import type { NoticesStore } from "./notices-store.ts";
import type { QueueStore } from "./queue-store.ts";
import type { RecoveryStore } from "./recovery-store.ts";

export interface NewSession {
  id: string;
  taskId: string;
  agentId: string;
  options: SessionOptions;
  resumedFrom?: string;
}

export interface NewFile {
  kind: "file" | "image";
  name: string;
  mimeType?: string;
  content: Buffer;
}

export interface NewLibraryItem {
  workspaceId: string;
  attachmentId: string;
  givenTo: LibraryAudience;
  addedByAgentId?: string;
}

// An item given in a task that no agent there has opened yet.
export interface UnopenedItem {
  itemId: string;
  kind: Attachment["kind"];
  path: string;
}

// A connector's tool as its app lists it (MCP `Tool`); a read when `readOnlyHint` is true.
export interface ConnectorTool {
  name: string;
  title?: string;
  description?: string;
  inputSchema: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean; title?: string };
}

export interface NewConnector {
  setup: ConnectorSetup;
  audience: Audience;
  permission: ConnectorPermission;
  status: ConnectorStatus;
  tools: ConnectorTool[];
}

// A field left out stays as it is.
export interface ConnectorUpdate {
  audience?: Audience;
  permission?: ConnectorPermission;
  enabled?: boolean;
  status?: ConnectorStatus;
}

export interface NewConnectorCall {
  connectorId: string;
  sessionId: string;
  tool: string;
  input: unknown;
  change: boolean;
  outcome: ConnectorCallOutcome;
}

export interface NewAgentRecord {
  name: string;
  displayName?: string;
  colour: AgentColour;
  role?: string;
  purpose?: string;
  group?: string;
  departmentId?: string;
  autonomy?: Autonomy;
  guest?: true;
  profileId?: string;
  settings: AgentSettings;
}

// An agent's fields that can change; one left out is cleared, except its colour, which stays.
export interface AgentChange {
  colour?: AgentColour;
  role?: string | undefined;
  purpose?: string | undefined;
  group?: string | undefined;
  departmentId?: string | undefined;
  autonomy?: Autonomy | undefined;
  profileId?: string | undefined;
  settings: AgentSettings;
}

export interface WorkspaceActivity {
  taskCount: number;
  // Newest first, at most five.
  recentTasks: TaskRecord[];
  openTaskIds: string[];
}

// Where a team the lead has yet to propose would work.
export interface TeamSetup {
  workspaceId: string;
  autonomy: Autonomy;
}

// A chief's task has a lead only; a team's task also has its department or the team to propose.
export type TaskTeam =
  | { leadAgentId: string; departmentId: string }
  | { leadAgentId: string; setup: TeamSetup }
  | { leadAgentId: string; workerAgentIds: string[] }
  | { leadAgentId: string };

// A piece of a chief's plan names the chief's task. Without `efficient`, a piece follows its goal
// and any other task the app's default (D-94).
export interface TaskPlacement {
  parentTaskId?: string;
  origin?: TaskOrigin;
  workspaceId?: string;
  queued?: true;
  efficient?: boolean;
  milestones?: boolean;
  updates?: boolean;
  // Send result to: only a task a person started asks for it.
  sendResult?: boolean;
}

export type NewPiece = Pick<PlanPiece, "taskId" | "key" | "title" | "brief" | "waitsOn"> &
  (
    | { departmentId: string; workspaceId?: string | undefined }
    | { newDepartment: NonNullable<PlanPiece["newDepartment"]> }
  );

// Fields left out keep their value; a piece that ends gets its end time.
export type PieceChange = Partial<
  Pick<PlanPiece, "status" | "departmentId" | "pieceTaskId" | "result">
>;

// The first of `workspaceIds` is the default.
export type NewDepartment = Omit<DepartmentRecord, "id" | "createdAt" | "workspaceId">;

export type NewDelegation = Pick<
  DelegationRecord,
  "taskId" | "workerAgentId" | "workerSessionId" | "brief"
> & { title?: string | undefined };

export type NewMilestone = Pick<MilestoneRecord, "taskId" | "outcome" | "see" | "origin"> & {
  delegationId?: string | undefined;
  pieceId?: string | undefined;
  changedBy?: string | undefined;
  delivery?: MilestoneDelivery | undefined;
};

// Every field given is written; one given as undefined is cleared.
export type MilestoneChange = {
  [Key in "outcome" | "see" | "status"]?: MilestoneRecord[Key];
} & {
  [Key in "proof" | "reportedBy" | "changedBy" | "delivery"]?: MilestoneRecord[Key] | undefined;
};

export type DelegationEnd = Exclude<DelegationRecord["status"], "working">;

// Where a check's sandbox is, so it can be removed after a restart too (D-73).
export interface CheckSandbox {
  path: string;
  // A worktree's repository, removed through the git of its environment.
  repository?: string;
  environment?: EnvironmentSpec;
}

export type NewCheck = Omit<CheckRecord, "id" | "createdAt" | "endedAt" | "results" | "notes">;

// A result shown again in its task adds a version; `kept` says whether its copy is saved.
export interface ShownOutput {
  taskId: string;
  agentId: string;
  sessionId: string;
  title: string;
  target: OutputTarget;
  kept: boolean;
}

// Fields left out keep their value; a check that ends gets its end time.
export type CheckChange = Partial<Pick<CheckRecord, "status" | "items" | "results" | "notes">>;

// `position` orders events across all sessions and is the cursor every reader resumes from.
export interface StoredEvent {
  position: number;
  event: SessionEvent;
}

export interface EventQuery {
  after: number;
  limit: number;
  sessionId?: string;
}

export interface TaskQuery {
  limit: number;
  cursor?: string;
}

export interface AgentSessionQuery {
  limit: number;
  before?: string;
}

export type TurnOutcome = Extract<SessionEvent, { type: "turn.ended" }>["payload"]["outcome"];

export interface LatestTurn {
  ended: boolean;
  at: string;
  outcome?: TurnOutcome;
}

export type ChangeListener = (change: Change) => void;

// Synchronous on purpose: an in-process SQLite write takes microseconds (D-15).
export interface Store {
  // Kept in files of their own over the same database (D-30).
  readonly recovery: RecoveryStore;
  readonly notices: NoticesStore;
  readonly queue: QueueStore;
  readonly automations: AutomationsStore;
  readonly automationEvents: AutomationEventsStore;
  readonly destinations: DestinationsStore;
  readonly feed: FeedStore;
  readonly answered: AnsweredStore;
  // Hears every record change after its write, in write order.
  subscribe(listener: ChangeListener): () => void;
  createTask(prompt: string, team?: TaskTeam, placement?: TaskPlacement): TaskRecord;
  taskSetup(taskId: string): TeamSetup | undefined;
  joinDepartment(taskId: string, departmentId: string): TaskRecord;
  // A department works on one goal at a time.
  activeTaskOf(departmentId: string): string | undefined;
  // The chief runs one goal at a time.
  openTaskOfLead(agentId: string): string | undefined;
  oldestQueuedTask(): string | undefined;
  // Queued ones too.
  unendedTaskOfLead(agentId: string): string | undefined;
  // Leaving "ended" clears the review.
  setTaskState(taskId: string, state: TaskState): void;
  markReviewed(taskId: string): TaskRecord;
  setTaskPause(taskId: string, pause: TaskPause | undefined): TaskRecord;
  setTaskChecklist(taskId: string, checklist: TaskChecklist): TaskRecord;
  setTaskTitle(taskId: string, title: string): TaskRecord;
  setTaskEfficient(taskId: string, efficient: boolean): TaskRecord;
  setTaskMilestones(taskId: string, milestones: boolean): TaskRecord;
  setTaskUpdates(taskId: string, updates: boolean): TaskRecord;
  setTaskSendResult(taskId: string, on: boolean): TaskRecord;
  setTaskDelivery(taskId: string, delivery: Delivery): TaskRecord;
  getTask(id: string): TaskRecord | undefined;
  // The tasks of agent checks, with the automation each looked for.
  listCheckTasks(): { taskId: string; automationId: string }[];
  // Newest first.
  listTasks(query: TaskQuery): TaskPage;
  listActiveTasks(): TaskSummary[];
  listPausedTasks(): TaskSummary[];
  // With a session a close, crash or pause cut off at or after this time, newest first.
  listInterruptedTasks(since: number): TaskSummary[];
  searchTasks(filters: TaskSearch): TaskSearchResult;
  // An agent that worked on no other task is deleted with it. With `keepUsage`, Usage still
  // counts its tokens, under `agentId` when one is given, else under the agent that spent them.
  deleteTask(id: string, keepUsage?: { agentId?: string }): Promise<void>;
  // At launch: tasks a quit cut off between their creation and their first start.
  deleteUnstartedTasks(): Promise<void>;
  // What prunes freed goes back to the disk, a step at a time, once it is worth it.
  returnFreeSpace(): Promise<void>;
  // A copy of the database while it is in use; ends early, with an error, once `stopped` is true.
  copyTo(file: string, stopped: () => boolean): Promise<void>;
  createSession(session: NewSession): SessionRecord;
  getSession(id: string): SessionRecord | undefined;
  listSessions(taskId: string): SessionRecord[];
  // Across all the agent's tasks, newest first.
  listAgentSessions(agentId: string, query: AgentSessionQuery): SessionPage;
  latestTurn(sessionId: string): LatestTurn | undefined;
  // A prompt or core answer was stored after the latest turn started.
  owesTurn(sessionId: string): boolean;
  // A subagent's messages do not count.
  lastMessage(sessionId: string): string | undefined;
  // Grows when files reach a running session, so the policy and a resume see them.
  updateSessionOptions(id: string, options: SessionOptions): SessionRecord;
  // Run at startup; the sessions' delegations are cut off too.
  markInterrupted(): SessionRecord[];
  interruptSessions(sessionIds: string[]): void;
  createDelegation(delegation: NewDelegation): DelegationRecord;
  listDelegations(taskId: string): DelegationRecord[];
  workingDelegation(workerSessionId: string): DelegationRecord | undefined;
  endDelegation(id: string, status: DelegationEnd, result?: string): void;
  // The same piece, carried on by the worker's new session (D-94).
  moveDelegation(id: string, workerSessionId: string): DelegationRecord;
  // The same part at work again, after its lead sent it back; it is no longer accepted.
  reopenDelegation(id: string, workerSessionId: string, sendBack: SendBack): DelegationRecord;
  raiseSendBackLimit(id: string): DelegationRecord;
  setDelegationAccepted(id: string, accepted: "new" | "seen"): DelegationRecord;
  // A retry in a new session goes on with the same part: its name, send-backs and milestones.
  carryPart(fromId: string, toId: string): void;
  createMilestone(milestone: NewMilestone): MilestoneRecord;
  getMilestone(id: string): MilestoneRecord | undefined;
  milestoneByKey(taskId: string, key: string): MilestoneRecord | undefined;
  // The goal's and its parts', oldest first.
  listMilestones(taskId: string): MilestoneRecord[];
  updateMilestone(id: string, change: MilestoneChange): MilestoneRecord;
  removeMilestone(id: string): void;
  // Written before their part, so the worker's brief can name them.
  assignMilestones(milestoneIds: string[], delegationId: string): void;
  // A chief's piece starts: its milestones become its department task's goal milestones.
  moveMilestonesOfPiece(pieceId: string, taskId: string): void;
  createCheck(check: NewCheck, sandbox: CheckSandbox): CheckRecord;
  getCheck(id: string): CheckRecord | undefined;
  // Oldest first.
  listChecks(taskId: string): CheckRecord[];
  checkOfSession(checkerSessionId: string): CheckRecord | undefined;
  updateCheck(id: string, change: CheckChange): CheckRecord;
  // Run at startup: no checker survives a restart.
  stopOpenChecks(): void;
  // Every sandbox not yet removed, or a task's.
  checkSandboxes(taskId?: string): { checkId: string; sandbox: CheckSandbox }[];
  sandboxRemoved(checkId: string): void;
  showOutput(output: ShownOutput): OutputRecord;
  getOutput(id: string): OutputRecord | undefined;
  // A task's, or the latest across tasks; newest first.
  listOutputs(taskId?: string): OutputRecord[];
  outputPictured(id: string): OutputRecord;
  // From the latest turn that reported it.
  contextTokens(sessionId: string): number | undefined;
  createPiece(piece: NewPiece): PlanPiece;
  getPiece(id: string): PlanPiece | undefined;
  // Oldest first.
  listPieces(taskId: string): PlanPiece[];
  pieceOfTask(pieceTaskId: string): PlanPiece | undefined;
  // Waiting, queued or working, across all chief tasks, oldest first.
  listOpenPieces(): PlanPiece[];
  updatePiece(id: string, change: PieceChange): PlanPiece;
  // Nothing is returned for a text fragment, which is never stored.
  append(event: SessionEvent): StoredEvent | undefined;
  readEvents(query: EventQuery): StoredEvent[];
  listLimits(): AccountLimits[];
  // The latest an account's plan usage was read, such as when the user refreshes it.
  saveLimits(entry: AccountLimits): void;
  // Tokens per account, agent, task and model, over the turns that ended since then.
  accountUsageSince(since: string): TaskModelUsage[];
  // One turn of a draft outside any task, read back by `accountUsageSince` as `draftingAgentId`.
  keepDraftUsage(entry: { accountId: string; model: string | undefined; usage: TokenUsage }): void;
  // What a harness conversation's sessions recorded so far, over all of them.
  conversationUsage(harness: string, harnessSessionId: string): TokenUsage;
  // Sessions on the harness that ended since then and have turns not yet recounted.
  sessionsToRecount(harness: string, since: string): SessionRecord[];
  nextSequence(sessionId: string): number;
  // Only the logins the user added; the default ones are no record (D-61).
  createAccount(account: Account): Account;
  getAccount(id: string): Account | undefined;
  listAccounts(): Account[];
  renameAccount(id: string, name: string): Account;
  deleteAccount(id: string): void;
  readOverflow(sessionId: string, sequence: number): string;
  listPendingRequests(): PendingRequestList;
  createAgent(agent: NewAgentRecord): AgentRecord;
  getAgent(id: string): AgentRecord | undefined;
  // The handle, or the display name in any case, belongs to an agent.
  isNameTaken(name: string, displayName?: string): boolean;
  // The colours of the newest agents.
  recentColours(limit: number): string[];
  listAgents(): AgentRecord[];
  listStandingAgents(): AgentRecord[];
  getAgents(ids: readonly string[]): AgentRecord[];
  // Changes the display name, the handle, or both.
  renameAgent(id: string, change: RenameAgentRequest): AgentRecord;
  updateAgent(id: string, change: AgentChange): AgentRecord;
  createDepartment(department: NewDepartment): DepartmentRecord;
  getDepartment(id: string): DepartmentRecord | undefined;
  listDepartments(): DepartmentRecord[];
  updateDepartment(id: string, settings: DepartmentSettings): DepartmentRecord;
  // Its members leave it; its tasks keep its name.
  removeDepartment(id: string): void;
  tasksOfDepartment(id: string): string[];
  // A removed one that no task or plan names any more.
  deleteDepartmentIfUnused(id: string): void;
  // Only an agent outside any department, chief and task.
  deleteAgentIfUnused(id: string): void;
  // Lead first, then workers in join order.
  listMembers(departmentId: string): AgentRecord[];
  createProfile(profile: ProfileRequest): ProfileRecord;
  getProfile(id: string): ProfileRecord | undefined;
  listProfiles(): ProfileRecord[];
  countProfileUses(): ProfileUses;
  updateProfile(id: string, profile: ProfileRequest): ProfileRecord;
  // Agents made from it keep the settings it had when they were made.
  deleteProfile(id: string): void;
  // Oldest first, so the starters lead.
  listReviewers(): ReviewerRecord[];
  createReviewer(reviewer: ReviewerRequest): ReviewerRecord;
  updateReviewer(id: string, reviewer: ReviewerRequest): ReviewerRecord;
  deleteReviewer(id: string): void;
  createWorkspace(workspace: WorkspaceRequest): WorkspaceRecord;
  getWorkspace(id: string): WorkspaceRecord | undefined;
  // Most recently used first.
  listWorkspaces(): WorkspaceRecord[];
  updateWorkspace(id: string, workspace: WorkspaceRequest): WorkspaceRecord;
  deleteWorkspace(id: string): void;
  workspaceActivity(id: string): WorkspaceActivity;
  // Moves it to the top of the list.
  useWorkspace(id: string): WorkspaceRecord;
  // Copied into the data folder, read-only.
  saveFile(file: NewFile): Attachment;
  // Streamed to disk, for a file of any size (D-151).
  saveFileFrom(
    file: Omit<NewFile, "content">,
    content: AsyncIterable<Uint8Array>,
  ): Promise<Attachment>;
  linkFolder(path: string): Attachment;
  getAttachment(id: string): Attachment | undefined;
  // The newest one at that path.
  attachmentAt(path: string): Attachment | undefined;
  // Oldest first.
  taskAttachments(taskId: string): Attachment[];
  // Deleted with the task, unless another task was sent them too.
  linkAttachments(taskId: string, attachmentIds: string[]): void;
  // Uploaded before then, never sent and not in the Library.
  deleteUnsentAttachments(before: Date): Promise<void>;
  // Every workspace's, oldest first.
  listLibrary(): LibraryItem[];
  getLibraryItem(id: string): LibraryItem | undefined;
  libraryItemOf(attachmentId: string): LibraryItem | undefined;
  // Oldest first.
  libraryOfWorkspace(workspaceId: string): LibraryItem[];
  addLibraryItem(item: NewLibraryItem): LibraryItem;
  // A file replaced or removed stays while a task it was sent in does.
  changeLibraryItem(id: string, change: LibraryItemChange): Promise<LibraryItem>;
  removeLibraryItem(id: string): Promise<void>;
  noteLibraryGiven(itemId: string, taskId: string): void;
  libraryUnopenedIn(taskId: string): UnopenedItem[];
  noteLibraryOpened(itemId: string, taskId: string, at: Date): void;
  createConnector(connector: NewConnector): ConnectorRecord;
  getConnector(id: string): ConnectorRecord | undefined;
  // Oldest first.
  listConnectors(): ConnectorRecord[];
  updateConnector(id: string, update: ConnectorUpdate): ConnectorRecord;
  connectorTools(id: string): ConnectorTool[];
  saveConnectorTools(id: string, tools: ConnectorTool[]): void;
  // Its calls go with it.
  deleteConnector(id: string): void;
  // Filed under the agent's department at the time.
  recordConnectorCall(call: NewConnectorCall): ConnectorCall;
  // An asked call, once the user answered.
  endConnectorCall(id: string, outcome: ConnectorCallOutcome): void;
  connectorActivity(id: string, query: ConnectorActivityQuery, since: Date): ConnectorActivity;
  readSettings(): Settings;
  // Only the settings given change.
  saveSettings(settings: Settings): void;
  clearSetting(key: keyof Settings): void;
  size(): Promise<StoreSize>;
  close(): void;
}

type RecordKind =
  | "task"
  | "session"
  | "result"
  | "workspace"
  | "agent"
  | "reviewer"
  | "attachment"
  | "library item"
  | "profile"
  | "department"
  | "account"
  | "output"
  | "delegation"
  | "check"
  | "piece"
  | "milestone"
  | "connector"
  | "automation"
  | "run"
  | "destination"
  | "feed post"
  | "picture"
  | "backup";

// The user reads these, so each kind is named the way the app names it.
const RECORD_WORDS: Record<RecordKind, string> = {
  task: "task",
  session: "agent run",
  result: "result",
  workspace: "workspace",
  agent: "agent",
  reviewer: "reviewer",
  attachment: "file",
  "library item": "Library file",
  profile: "profile",
  department: "department",
  account: "account",
  output: "output",
  delegation: "handed-out work",
  check: "check",
  piece: "part of the plan",
  milestone: "milestone",
  connector: "app",
  automation: "automation",
  run: "run",
  destination: "connected app",
  "feed post": "Feed post",
  picture: "picture",
  backup: "copy",
};

export class RecordNotFoundError extends Error {
  constructor(kind: RecordKind) {
    super(`This ${RECORD_WORDS[kind]} no longer exists.`);
    this.name = "RecordNotFoundError";
  }
}

export class TaskActiveError extends Error {
  constructor() {
    super("This task's agents are still working. Stop them before you delete the task.");
    this.name = "TaskActiveError";
  }
}

export class InUseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InUseError";
  }
}

export class NameTakenError extends Error {
  constructor(name: string) {
    super(`Another agent is already called ${name}.`);
    this.name = "NameTakenError";
  }
}

export class StoreFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StoreFileError";
  }
}

export class StoreDamagedError extends StoreFileError {
  constructor(file: string) {
    super(`${file} is damaged.`);
    this.name = "StoreDamagedError";
  }
}
