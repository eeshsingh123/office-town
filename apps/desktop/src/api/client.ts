import {
  type Account,
  type AccountKeyRequest,
  type AccountLimits,
  type AccountLogin,
  type AccountStatus,
  type AccountUsage,
  type AgentCommand,
  type AgentProfileRequest,
  type AgentRecord,
  type AgentSettings,
  type AnsweredPage,
  type AnsweredQuery,
  type AnswerPermissionsRequest,
  type AnswerPermissionsResult,
  type ApiError,
  type Attachment,
  type AutomationDraftReply,
  type AutomationDraftRequest,
  type AutomationModelRequest,
  type AutomationPreview,
  type AutomationPreviewRequest,
  type AutomationRecord,
  type AutomationRequest,
  type AutomationRun,
  type AutomationSuggestion,
  accountLimitsSchema,
  accountLoginSchema,
  accountSchema,
  accountStatusSchema,
  accountUsageSchema,
  agentRecordSchema,
  answeredPageSchema,
  answerPermissionsResultSchema,
  apiErrorSchema,
  attachmentSchema,
  automationDraftReplySchema,
  automationListSchema,
  automationPreviewSchema,
  automationRecordSchema,
  automationRunSchema,
  automationSuggestionListSchema,
  type BackupList,
  backupListSchema,
  type CheckRecord,
  type CheckRequest,
  type CheckTrial,
  type CheckTrialRequest,
  type ChiefDraftReply,
  type ChiefDraftRequest,
  type ConnectorAction,
  type ConnectorActivity,
  type ConnectorActivityQuery,
  type ConnectorCatalog,
  type ConnectorChange,
  type ConnectorRecord,
  type ConnectorTestRequest,
  checkRecordSchema,
  checkTrialSchema,
  chiefDraftReplySchema,
  connectorActivitySchema,
  connectorCatalogSchema,
  connectorRecordSchema,
  connectorSignInSchema,
  connectorTestSchema,
  type DelegationRecord,
  type DepartmentDraftReply,
  type DepartmentDraftRequest,
  type DepartmentRecord,
  type DepartmentSettings,
  type DestinationRecord,
  type DestinationRequest,
  type Display,
  delegationRecordSchema,
  departmentDraftReplySchema,
  departmentRecordSchema,
  destinationListSchema,
  destinationRecordSchema,
  displaySchema,
  type EnvironmentList,
  type EnvironmentSpec,
  environmentListSchema,
  type FeedPage,
  type FeedQuery,
  type FoundPage,
  type FoundPageQuery,
  feedPageSchema,
  foundPageSchema,
  type HarnessCatalog,
  type HarnessDescription,
  type HarnessInstall,
  type HarnessStatus,
  harnessCatalogSchema,
  harnessDescriptionSchema,
  harnessInstallSchema,
  harnessStatusSchema,
  type ImproveTextReply,
  type ImproveTextRequest,
  improveTextReplySchema,
  type LibraryItem,
  type LibraryItemChange,
  libraryItemSchema,
  type MilestoneRecord,
  type MilestoneText,
  milestoneRecordSchema,
  type NewAccountRequest,
  type NewAutomationRequest,
  type NewConnectorRequest,
  type NewDepartmentRequest,
  type NewLibraryItemRequest,
  type Notifications,
  notificationsSchema,
  type Onboarding,
  type OutputFileQuery,
  type OutputRecord,
  onboardingSchema,
  outputRecordSchema,
  type PendingRequestList,
  type PlanPiece,
  type PreviewReply,
  type ProfileRecord,
  type ProfileRequest,
  type ProfileUses,
  type ProgressUpdates,
  type ProviderSetupRequest,
  pendingRequestListSchema,
  planPieceSchema,
  previewReplySchema,
  profileRecordSchema,
  profileUsesSchema,
  progressUpdatesSchema,
  type RenameAgentRequest,
  type ReviewerRecord,
  type ReviewerRequest,
  type RoomPosition,
  type RunPage,
  type RunPageQuery,
  reviewerRecordSchema,
  runPageSchema,
  type SaveFileReply,
  type SaveFileRequest,
  type SessionPage,
  type SessionRecord,
  type Settings,
  type StartTaskRequest,
  type StartTeamTaskRequest,
  type StepRequest,
  type StoppedTasks,
  type StoreSize,
  saveFileReplySchema,
  sessionPageSchema,
  sessionRecordSchema,
  settingsSchema,
  stoppedTasksSchema,
  storeSizeSchema,
  type TaskDefaultsRequest,
  type TaskDetail,
  type TaskModeRequest,
  type TaskOutputs,
  type TaskPage,
  type TaskRecord,
  type TaskSearch,
  type TaskSearchResult,
  type Team,
  type TelegramCode,
  taskDetailSchema,
  taskOutputsSchema,
  taskPageSchema,
  taskRecordSchema,
  taskSearchResultSchema,
  telegramCodeSchema,
  type Updates,
  type UpdatesRequest,
  type UserProfile,
  updatesSchema,
  userProfileSchema,
  type WorkspaceRecord,
  type WorkspaceRequest,
  type WorkspaceUsage,
  workspaceRecordSchema,
  workspaceUsageSchema,
} from "@office-town/contract";

interface Schema<T> {
  parse(data: unknown): T;
}

function listOf<T>(schema: Schema<T>): Schema<T[]> {
  return {
    parse: (data) => {
      if (!Array.isArray(data))
        throw new Error("The core answered with something other than a list.");
      return data.map((item) => schema.parse(item));
    },
  };
}

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: ApiError["error"];

  constructor(status: number, { error, message }: ApiError) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = error;
  }
}

// The page calls its own origin; the shell, or Vite in browser mode, forwards to the core (D-36).
async function call(method: string, path: string, body?: unknown): Promise<Response> {
  const response = await fetch(`/api${path}`, {
    method,
    ...(body === undefined ? {} : { body: body instanceof Blob ? body : JSON.stringify(body) }),
  });
  if (response.ok) return response;
  const error = apiErrorSchema.safeParse(await response.json().catch(() => undefined));
  throw new ApiRequestError(
    response.status,
    error.success ? error.data : { error: "internal", message: "Something went wrong. Try again." },
  );
}

async function read<T>(path: string, schema: Schema<T>): Promise<T> {
  return schema.parse(await (await call("GET", path)).json());
}

async function write<T>(method: string, path: string, body: unknown, schema: Schema<T>) {
  return schema.parse(await (await call(method, path, body)).json());
}

async function send(method: string, path: string, body?: unknown): Promise<void> {
  await call(method, path, body);
}

const id = encodeURIComponent;

const paramsOf = (query: Record<string, unknown>) =>
  new URLSearchParams(
    Object.entries(query).flatMap(([key, value]) =>
      value === undefined ? [] : [[key, String(value)]],
    ),
  );

function environmentQuery(environment: EnvironmentSpec): string {
  return environment.kind === "wsl"
    ? `environment=wsl&distro=${id(environment.distro)}`
    : "environment=native";
}

// Left out when empty, so a message without files reads as before.
const withFiles = (attachments: string[] = []) => (attachments.length === 0 ? {} : { attachments });

// A task's file, a kept version of a result, or a handover file.
function fileQuery(query: OutputFileQuery): string {
  if ("path" in query) return `path=${id(query.path)}`;
  if ("handover" in query) return `handover=${id(query.handover)}`;
  return `outputId=${id(query.outputId)}&version=${query.version}`;
}

// Read straight by an <img> or fetch, as the shell forwards the token.
export const fileAddress = (taskId: string, query: OutputFileQuery, limit?: number) =>
  `/api/tasks/${id(taskId)}/file?${fileQuery(query)}${limit === undefined ? "" : `&limit=${limit}`}`;

export const updateImageAddress = (imageId: string) => `/api/feed/images/${id(imageId)}`;

export const pictureAddress = (output: OutputRecord) =>
  `/api/outputs/${id(output.id)}/picture?at=${id(output.picturedAt ?? "")}`;

export const api = {
  listOutputs: (): Promise<OutputRecord[]> => read("/outputs", listOf(outputRecordSchema)),
  taskOutputs: (taskId: string): Promise<TaskOutputs> =>
    read(`/tasks/${id(taskId)}/outputs`, taskOutputsSchema),
  // Refused when the file changed after `modifiedAt` (D-149).
  saveFile: (taskId: string, request: SaveFileRequest): Promise<SaveFileReply> =>
    write("PUT", `/tasks/${id(taskId)}/file`, request, saveFileReplySchema),
  preview: (taskId: string, query: OutputFileQuery): Promise<PreviewReply> =>
    write("POST", `/tasks/${id(taskId)}/preview`, query, previewReplySchema),
  // Uncommitted changes or the latest commit's; empty outside git.
  changes: async (taskId: string, path: string): Promise<string> =>
    (await call("GET", `/tasks/${id(taskId)}/changes?path=${id(path)}`)).text(),
  savePicture: (outputId: string, png: Blob): Promise<OutputRecord> =>
    write("PUT", `/outputs/${id(outputId)}/picture`, png, outputRecordSchema),
  restartSite: (outputId: string, fresh: boolean): Promise<void> =>
    send("POST", `/outputs/${id(outputId)}/restart`, { fresh }),
  // Once the task is done; the store still holds every conversation (D-94).
  clearHandovers: (taskId: string): Promise<void> =>
    send("DELETE", `/tasks/${id(taskId)}/handovers`),
  uploadFile: (file: Blob, name: string): Promise<Attachment> =>
    write("POST", `/attachments?name=${id(name)}`, file, attachmentSchema),
  linkFolder: (path: string): Promise<Attachment> =>
    write("POST", "/attachments/folder", { path }, attachmentSchema),
  listLibrary: (): Promise<LibraryItem[]> => read("/library", listOf(libraryItemSchema)),
  addLibraryItem: (workspaceId: string, request: NewLibraryItemRequest): Promise<LibraryItem> =>
    write("POST", `/workspaces/${id(workspaceId)}/library`, request, libraryItemSchema),
  changeLibraryItem: (itemId: string, change: LibraryItemChange): Promise<LibraryItem> =>
    write("PUT", `/library/${id(itemId)}`, change, libraryItemSchema),
  removeLibraryItem: (itemId: string): Promise<void> => send("DELETE", `/library/${id(itemId)}`),
  listConnectors: (): Promise<ConnectorRecord[]> =>
    read("/connectors", listOf(connectorRecordSchema)),
  connectorCatalog: (): Promise<ConnectorCatalog> =>
    read("/connectors/catalog", connectorCatalogSchema),
  addConnector: (request: NewConnectorRequest): Promise<ConnectorRecord> =>
    write("POST", "/connectors", request, connectorRecordSchema),
  testConnector: (request: ConnectorTestRequest): Promise<ConnectorAction[]> =>
    write("POST", "/connectors/test", request, connectorTestSchema).then(({ tools }) => tools),
  connectorActions: (connectorId: string): Promise<ConnectorAction[]> =>
    read(`/connectors/${id(connectorId)}/actions`, connectorTestSchema).then(({ tools }) => tools),
  changeConnector: (connectorId: string, change: ConnectorChange): Promise<ConnectorRecord> =>
    write("PUT", `/connectors/${id(connectorId)}`, change, connectorRecordSchema),
  // Reads the provider apps again, such as one just connected on claude.ai.
  refreshConnectors: (): Promise<ConnectorRecord[]> =>
    write("POST", "/connectors/refresh", {}, listOf(connectorRecordSchema)),
  removeConnector: (connectorId: string): Promise<void> =>
    send("DELETE", `/connectors/${id(connectorId)}`),
  // The provider's page where the user adds an app; the provider keeps the sign-in (D-96).
  providerSetup: (request: ProviderSetupRequest): Promise<string> =>
    write("POST", "/connectors/setup", request, connectorSignInSchema).then(({ url }) => url),
  // The provider's page to sign a provider app in again, to open in the browser.
  connectorSignIn: (connectorId: string): Promise<string> =>
    write("POST", `/connectors/${id(connectorId)}/sign-in`, {}, connectorSignInSchema).then(
      ({ url }) => url,
    ),
  connectorActivity: (
    connectorId: string,
    { period, team, changes, before }: ConnectorActivityQuery,
  ): Promise<ConnectorActivity> => {
    const query = new URLSearchParams({
      ...(period === undefined ? {} : { period }),
      ...(team === undefined ? {} : { team }),
      ...(changes === true ? { changes: "true" } : {}),
      ...(before === undefined ? {} : { before: String(before) }),
    });
    return read(`/connectors/${id(connectorId)}/activity?${query}`, connectorActivitySchema);
  },
  listTasks: (cursor?: string): Promise<TaskPage> =>
    read(`/tasks${cursor === undefined ? "" : `?cursor=${id(cursor)}`}`, taskPageSchema),
  listActiveTasks: (): Promise<TaskPage> => read("/tasks?active=true", taskPageSchema),
  searchTasks: (search: Partial<TaskSearch>): Promise<TaskSearchResult> => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(search)) {
      const text = Array.isArray(value) ? value.join(",") : String(value ?? "");
      if (text !== "") query.set(key, text);
    }
    return read(`/tasks/search?${query}`, taskSearchResultSchema);
  },
  getTask: (taskId: string): Promise<TaskDetail> => read(`/tasks/${id(taskId)}`, taskDetailSchema),
  deleteTask: (taskId: string): Promise<void> => send("DELETE", `/tasks/${id(taskId)}`),
  getSession: (sessionId: string): Promise<SessionRecord> =>
    read(`/sessions/${id(sessionId)}`, sessionRecordSchema),
  command: (sessionId: string, command: AgentCommand): Promise<void> =>
    send("POST", `/sessions/${id(sessionId)}/commands`, command),
  stop: (sessionId: string): Promise<void> => send("POST", `/sessions/${id(sessionId)}/stop`),
  readResult: async (sessionId: string, sequence: number): Promise<string> =>
    (await call("GET", `/sessions/${id(sessionId)}/results/${sequence}`)).text(),
  listPendingRequests: (): Promise<PendingRequestList> =>
    read("/pending-requests", pendingRequestListSchema),
  // Newest first; `before` is the oldest one already shown.
  answeredRequests: ({ before, type, search }: AnsweredQuery = {}): Promise<AnsweredPage> => {
    const query = new URLSearchParams({
      ...(before === undefined ? {} : { before }),
      ...(type === undefined ? {} : { type }),
      ...(search === undefined ? {} : { search }),
    });
    return read(`/answered-requests?${query}`, answeredPageSchema);
  },
  answerPermissions: (request: AnswerPermissionsRequest): Promise<AnswerPermissionsResult> =>
    write("POST", "/pending-requests/answer", request, answerPermissionsResultSchema),
  startTask: (request: StartTaskRequest): Promise<SessionRecord> =>
    write("POST", "/tasks", request, sessionRecordSchema),
  startTeamTask: (request: StartTeamTaskRequest): Promise<SessionRecord> =>
    write("POST", "/tasks/team", request, sessionRecordSchema),
  stopTeam: (taskId: string): Promise<void> => send("POST", `/tasks/${id(taskId)}/stop`),
  continueTask: (taskId: string, prompt: string): Promise<SessionRecord> =>
    write("POST", `/tasks/${id(taskId)}/continue`, { prompt }, sessionRecordSchema),
  setTaskOptions: (taskId: string, options: TaskModeRequest): Promise<TaskRecord> =>
    write("PUT", `/tasks/${id(taskId)}/options`, options, taskRecordSchema),
  listMilestones: (taskId: string): Promise<MilestoneRecord[]> =>
    read(`/tasks/${id(taskId)}/milestones`, listOf(milestoneRecordSchema)),
  addMilestone: (
    taskId: string,
    text: MilestoneText,
    delegationId?: string,
  ): Promise<MilestoneRecord> =>
    write(
      "POST",
      `/tasks/${id(taskId)}/milestones`,
      { ...text, ...(delegationId === undefined ? {} : { delegationId }) },
      milestoneRecordSchema,
    ),
  editMilestone: (milestoneId: string, text: MilestoneText): Promise<MilestoneRecord> =>
    write("PUT", `/milestones/${id(milestoneId)}`, text, milestoneRecordSchema),
  removeMilestone: (milestoneId: string): Promise<void> =>
    send("DELETE", `/milestones/${id(milestoneId)}`),
  askStep: (taskId: string, request: StepRequest): Promise<void> =>
    send("POST", `/tasks/${id(taskId)}/steps`, request),
  markPartSeen: (delegationId: string): Promise<DelegationRecord> =>
    write("POST", `/delegations/${id(delegationId)}/seen`, undefined, delegationRecordSchema),
  markReviewed: (taskId: string): Promise<TaskRecord> =>
    write("POST", `/tasks/${id(taskId)}/reviewed`, undefined, taskRecordSchema),
  startChiefTask: (
    goal: string,
    attachments?: string[],
    options?: TaskModeRequest,
  ): Promise<TaskDetail> =>
    write(
      "POST",
      "/tasks/chief",
      { goal, ...withFiles(attachments), ...options },
      taskDetailSchema,
    ),
  getPlan: (taskId: string): Promise<PlanPiece[]> =>
    read(`/tasks/${id(taskId)}/plan`, listOf(planPieceSchema)),
  getChief: (): Promise<AgentRecord> => read("/chief", agentRecordSchema),
  saveChief: (settings: AgentSettings): Promise<AgentRecord> =>
    write("PUT", "/chief", { settings }, agentRecordSchema),
  removeChief: (): Promise<void> => send("DELETE", "/chief"),
  draftChief: (request: ChiefDraftRequest): Promise<ChiefDraftReply> =>
    write("POST", "/drafts/chief", request, chiefDraftReplySchema),
  draftDepartments: (request: DepartmentDraftRequest): Promise<DepartmentDraftReply> =>
    write("POST", "/drafts/departments", request, departmentDraftReplySchema),
  improveText: (request: ImproveTextRequest): Promise<ImproveTextReply> =>
    write("POST", "/drafts/improve", request, improveTextReplySchema),
  // Its own request then fails; the last finished version stays.
  stopDraft: (draftId: string): Promise<void> => send("POST", `/drafts/${id(draftId)}/stop`),
  messageAgent: (
    agentId: string,
    text: string,
    taskId?: string,
    attachments?: string[],
  ): Promise<void> =>
    send("POST", `/agents/${id(agentId)}/messages`, { text, taskId, ...withFiles(attachments) }),
  listDelegations: (taskId: string): Promise<DelegationRecord[]> =>
    read(`/tasks/${id(taskId)}/delegations`, listOf(delegationRecordSchema)),
  startCheck: (taskId: string, request: CheckRequest): Promise<CheckRecord> =>
    write("POST", `/tasks/${id(taskId)}/checks`, request, checkRecordSchema),
  listChecks: (taskId: string): Promise<CheckRecord[]> =>
    read(`/tasks/${id(taskId)}/checks`, listOf(checkRecordSchema)),
  listDepartments: (): Promise<DepartmentRecord[]> =>
    read("/departments", listOf(departmentRecordSchema)),
  createDepartment: (request: NewDepartmentRequest): Promise<DepartmentRecord> =>
    write("POST", "/departments", request, departmentRecordSchema),
  updateDepartment: (departmentId: string, settings: DepartmentSettings) =>
    write("PUT", `/departments/${id(departmentId)}`, settings, departmentRecordSchema),
  changeTeam: (departmentId: string, team: Team) =>
    write("PUT", `/departments/${id(departmentId)}/team`, team, departmentRecordSchema),
  removeDepartment: (departmentId: string, withHistory: boolean): Promise<void> =>
    send("DELETE", `/departments/${id(departmentId)}${withHistory ? "?history=delete" : ""}`),
  listHarnesses: (): Promise<HarnessDescription[]> =>
    read("/harnesses", listOf(harnessDescriptionSchema)),
  readCatalog: (harness: string, environment: EnvironmentSpec): Promise<HarnessCatalog> =>
    read(
      `/harnesses/${id(harness)}/catalog?${environmentQuery(environment)}`,
      harnessCatalogSchema,
    ),
  listEnvironments: (): Promise<EnvironmentList> => read("/environments", environmentListSchema),
  listWorkspaces: (): Promise<WorkspaceRecord[]> =>
    read("/workspaces", listOf(workspaceRecordSchema)),
  createWorkspace: (workspace: WorkspaceRequest): Promise<WorkspaceRecord> =>
    write("POST", "/workspaces", workspace, workspaceRecordSchema),
  updateWorkspace: (workspaceId: string, workspace: WorkspaceRequest): Promise<WorkspaceRecord> =>
    write("PUT", `/workspaces/${id(workspaceId)}`, workspace, workspaceRecordSchema),
  deleteWorkspace: (workspaceId: string): Promise<void> =>
    send("DELETE", `/workspaces/${id(workspaceId)}`),
  listWorkspaceUsage: (): Promise<WorkspaceUsage[]> =>
    read("/workspaces/usage", listOf(workspaceUsageSchema)),
  readSettings: (): Promise<Settings> => read("/settings", settingsSchema),
  feed: ({ before, show, departmentId, search }: Partial<FeedQuery> = {}): Promise<FeedPage> => {
    const query = new URLSearchParams({
      ...(before === undefined ? {} : { before }),
      ...(show === undefined || show === "all" ? {} : { show }),
      ...(departmentId === undefined ? {} : { departmentId }),
      ...(search === undefined ? {} : { search }),
    });
    return read(`/feed?${query}`, feedPageSchema);
  },
  // Newest first; `before` is the oldest update already shown.
  progressUpdates: (postId: string, before?: string): Promise<ProgressUpdates> =>
    read(
      `/feed/posts/${id(postId)}/updates${before === undefined ? "" : `?before=${id(before)}`}`,
      progressUpdatesSchema,
    ),
  markFeedSeen: (at: string): Promise<void> => send("POST", "/feed/seen", { at }),
  setSuggestions: (on: boolean): Promise<void> => send("PUT", "/feed/suggestions", { on }),
  dismissSuggestion: (postId: string): Promise<void> => send("DELETE", `/feed/${id(postId)}`),
  deleteFeedCard: (postId: string): Promise<void> => send("DELETE", `/feed/${id(postId)}`),
  fewerSuggestions: (postId: string): Promise<void> => send("POST", `/feed/${id(postId)}/fewer`),
  saveOnboarding: (onboarding: Onboarding): Promise<Onboarding> =>
    write("PUT", "/onboarding", onboarding, onboardingSchema),
  saveDisplay: (display: Display): Promise<Display> =>
    write("PUT", "/display", display, displaySchema),
  listStoppedTasks: (): Promise<StoppedTasks> => read("/stopped-tasks", stoppedTasksSchema),
  resumeStoppedTasks: (taskIds: string[]): Promise<StoppedTasks> =>
    write("POST", "/stopped-tasks/resume", { taskIds }, stoppedTasksSchema),
  closeStoppedTasks: (): Promise<void> => send("POST", "/stopped-tasks/close"),
  listAutomations: async (): Promise<AutomationRecord[]> =>
    (await read("/automations", automationListSchema)).automations,
  createAutomation: (request: NewAutomationRequest): Promise<AutomationRecord> =>
    write("POST", "/automations", request, automationRecordSchema),
  checkAutomation: (automationId: string): Promise<void> =>
    send("POST", `/automations/${id(automationId)}/check`),
  checkNow: (request: CheckTrialRequest): Promise<CheckTrial> =>
    write("POST", "/automations/check-now", request, checkTrialSchema),
  listFound: (automationId: string, query: FoundPageQuery): Promise<FoundPage> =>
    read(`/automations/${id(automationId)}/found?${paramsOf(query)}`, foundPageSchema),
  runFound: (automationId: string, keys: string[]): Promise<AutomationRun> =>
    write("POST", `/automations/${id(automationId)}/found/run`, { keys }, automationRunSchema),
  listAutomationSuggestions: async (): Promise<AutomationSuggestion[]> =>
    (await read("/automation-suggestions", automationSuggestionListSchema)).suggestions,
  dismissAutomationSuggestion: (suggestionId: string): Promise<void> =>
    send("POST", `/automation-suggestions/${id(suggestionId)}/dismiss`),
  updateAutomation: (automationId: string, request: AutomationRequest): Promise<AutomationRecord> =>
    write("PUT", `/automations/${id(automationId)}`, request, automationRecordSchema),
  turnAutomation: (automationId: string, enabled: boolean): Promise<AutomationRecord> =>
    write("POST", `/automations/${id(automationId)}/enabled`, { enabled }, automationRecordSchema),
  deleteAutomation: (automationId: string): Promise<void> =>
    send("DELETE", `/automations/${id(automationId)}`),
  pickAutomationModel: (
    automationId: string,
    request: AutomationModelRequest,
  ): Promise<AutomationRecord> =>
    write("POST", `/automations/${id(automationId)}/model`, request, automationRecordSchema),
  runAutomation: (automationId: string): Promise<AutomationRun> =>
    write("POST", `/automations/${id(automationId)}/run`, undefined, automationRunSchema),
  markLoginOffered: (): Promise<void> => send("POST", "/automations/login-offered"),
  listDestinations: async (): Promise<DestinationRecord[]> =>
    (await read("/destinations", destinationListSchema)).destinations,
  addDestination: (request: DestinationRequest): Promise<DestinationRecord> =>
    write("POST", "/destinations", request, destinationRecordSchema),
  updateDestination: (
    destinationId: string,
    request: DestinationRequest,
  ): Promise<DestinationRecord> =>
    write("PUT", `/destinations/${id(destinationId)}`, request, destinationRecordSchema),
  removeDestination: (destinationId: string): Promise<void> =>
    send("DELETE", `/destinations/${id(destinationId)}`),
  testDestination: (destinationId: string): Promise<void> =>
    send("POST", `/destinations/${id(destinationId)}/test`),
  linkTelegram: (destinationId: string): Promise<TelegramCode> =>
    write("POST", `/destinations/${id(destinationId)}/link`, undefined, telegramCodeSchema),
  unlinkTelegram: (destinationId: string): Promise<DestinationRecord> =>
    write("DELETE", `/destinations/${id(destinationId)}/link`, undefined, destinationRecordSchema),
  setNotes: (automationId: string, notes: string): Promise<AutomationRecord> =>
    write("PUT", `/automations/${id(automationId)}/notes`, { notes }, automationRecordSchema),
  cancelRun: (runId: string): Promise<void> => send("POST", `/automation-runs/${id(runId)}/cancel`),
  listRuns: (automationId: string, query: RunPageQuery): Promise<RunPage> =>
    read(`/automations/${id(automationId)}/runs?${paramsOf(query)}`, runPageSchema),
  previewAutomation: (request: AutomationPreviewRequest): Promise<AutomationPreview> =>
    write("POST", "/automations/preview", request, automationPreviewSchema),
  draftAutomation: (request: AutomationDraftRequest): Promise<AutomationDraftReply> =>
    write("POST", "/drafts/automations", request, automationDraftReplySchema),
  // Only the kinds given change; the answer is every kind the user set.
  saveNotifications: (change: Notifications): Promise<Notifications> =>
    write("PUT", "/notifications", change, notificationsSchema),
  // A kind left out of `routes` keeps its places.
  saveUpdates: (change: UpdatesRequest): Promise<Updates> =>
    write("PUT", "/updates", change, updatesSchema),
  saveTaskDefaults: (defaults: TaskDefaultsRequest): Promise<void> =>
    send("PUT", "/task-defaults", defaults),
  // `fresh` waits for every CLI to answer; otherwise the last result comes at once (D-93).
  readHarnessStatus: (fresh: boolean): Promise<HarnessStatus[]> =>
    read(`/harnesses/status${fresh ? "?fresh=true" : ""}`, listOf(harnessStatusSchema)),
  readHarnessStatusIn: (harness: string, environment: EnvironmentSpec): Promise<HarnessStatus> =>
    read(`/harnesses/${id(harness)}/status?${environmentQuery(environment)}`, harnessStatusSchema),
  saveRoomPosition: (roomId: string, position: RoomPosition): Promise<void> =>
    send("PUT", `/room-positions/${id(roomId)}`, position),
  forgetRoomPosition: (roomId: string): Promise<void> =>
    send("DELETE", `/room-positions/${id(roomId)}`),
  // Without ids, the standing team: department members and the chief.
  listAgents: (ids: readonly string[] = []): Promise<AgentRecord[]> =>
    read(
      `/agents${ids.length === 0 ? "" : `?ids=${ids.map(id).join(",")}`}`,
      listOf(agentRecordSchema),
    ),
  listAgentSessions: (agentId: string, before?: string): Promise<SessionPage> =>
    read(
      `/agents/${id(agentId)}/sessions${before === undefined ? "" : `?before=${id(before)}`}`,
      sessionPageSchema,
    ),
  renameAgent: (agentId: string, change: RenameAgentRequest): Promise<AgentRecord> =>
    write("PUT", `/agents/${id(agentId)}/name`, change, agentRecordSchema),
  updateAgent: (agentId: string, profile: AgentProfileRequest): Promise<AgentRecord> =>
    write("PUT", `/agents/${id(agentId)}`, profile, agentRecordSchema),
  saveYou: (you: UserProfile): Promise<UserProfile> => write("PUT", "/you", you, userProfileSchema),
  listProfiles: (): Promise<ProfileRecord[]> => read("/profiles", listOf(profileRecordSchema)),
  countProfileUses: (): Promise<ProfileUses> => read("/profiles/uses", profileUsesSchema),
  createProfile: (profile: ProfileRequest): Promise<ProfileRecord> =>
    write("POST", "/profiles", profile, profileRecordSchema),
  updateProfile: (profileId: string, profile: ProfileRequest): Promise<ProfileRecord> =>
    write("PUT", `/profiles/${id(profileId)}`, profile, profileRecordSchema),
  deleteProfile: (profileId: string): Promise<void> => send("DELETE", `/profiles/${id(profileId)}`),
  listReviewers: (): Promise<ReviewerRecord[]> => read("/reviewers", listOf(reviewerRecordSchema)),
  createReviewer: (reviewer: ReviewerRequest): Promise<ReviewerRecord> =>
    write("POST", "/reviewers", reviewer, reviewerRecordSchema),
  updateReviewer: (reviewerId: string, reviewer: ReviewerRequest): Promise<ReviewerRecord> =>
    write("PUT", `/reviewers/${id(reviewerId)}`, reviewer, reviewerRecordSchema),
  deleteReviewer: (reviewerId: string): Promise<void> =>
    send("DELETE", `/reviewers/${id(reviewerId)}`),
  listLimits: (): Promise<AccountLimits[]> => read("/limits", listOf(accountLimitsSchema)),
  // Asks each account's harness for its plan usage now; the latest come back. `asked` is the user's
  // own Refresh, the only one that reads a Mac's Keychain (D-117).
  refreshLimits: (asked: boolean): Promise<AccountLimits[]> =>
    write(
      "POST",
      `/limits/refresh${asked ? "?asked=true" : ""}`,
      undefined,
      listOf(accountLimitsSchema),
    ),
  listAccounts: (): Promise<Account[]> => read("/accounts", listOf(accountSchema)),
  createAccount: (account: NewAccountRequest): Promise<Account> =>
    write("POST", "/accounts", account, accountSchema),
  renameAccount: (accountId: string, name: string): Promise<Account> =>
    write("PUT", `/accounts/${id(accountId)}`, { name }, accountSchema),
  deleteAccount: (accountId: string): Promise<void> => send("DELETE", `/accounts/${id(accountId)}`),
  // Null where the harness cannot say who is signed in.
  // The core keeps a reading for a minute; `fresh` asks again, as right after a sign-in.
  readAccountStatus: (accountId: string, fresh = false): Promise<AccountStatus | null> =>
    read(
      `/accounts/${id(accountId)}/status${fresh ? "?fresh=1" : ""}`,
      accountStatusSchema.nullable(),
    ),
  saveAccountKey: (accountId: string, key: AccountKeyRequest): Promise<AccountStatus> =>
    write("POST", `/accounts/${id(accountId)}/key`, key, accountStatusSchema),
  installHarness: (harness: string): Promise<HarnessInstall> =>
    write("POST", `/harnesses/${id(harness)}/install`, {}, harnessInstallSchema),
  readHarnessInstall: (harness: string): Promise<HarnessInstall> =>
    read(`/harnesses/${id(harness)}/install`, harnessInstallSchema),
  startSignIn: (accountId: string): Promise<AccountLogin> =>
    write("POST", `/accounts/${id(accountId)}/sign-in`, {}, accountLoginSchema),
  readSignIn: (accountId: string): Promise<AccountLogin> =>
    read(`/accounts/${id(accountId)}/sign-in`, accountLoginSchema),
  sendSignInCode: (accountId: string, code: string): Promise<void> =>
    send("POST", `/accounts/${id(accountId)}/sign-in/code`, { code }),
  cancelSignIn: (accountId: string): Promise<void> =>
    send("DELETE", `/accounts/${id(accountId)}/sign-in`),
  listAccountUsage: (since: string): Promise<AccountUsage[]> =>
    read(`/usage?since=${id(since)}`, listOf(accountUsageSchema)),
  resumeAgentAt: (agentId: string, at: string): Promise<void> =>
    send("POST", `/agents/${id(agentId)}/resume-at`, { at }),
  // Without `at`, now.
  resumePaused: (accountId: string, at?: string): Promise<void> =>
    send("POST", `/accounts/${id(accountId)}/resume-paused`, at === undefined ? {} : { at }),
  listBackups: (): Promise<BackupList> => read("/backups", backupListSchema),
  backUpNow: (): Promise<BackupList> => write("POST", "/backups", {}, backupListSchema),
  restoreBackup: (name: string): Promise<void> =>
    send("POST", `/backups/${encodeURIComponent(name)}/restore`),
  readStoreSize: (): Promise<StoreSize> => read("/storage", storeSizeSchema),
};
