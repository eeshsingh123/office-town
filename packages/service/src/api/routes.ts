import {
  agentCommandSchema,
  agentListQuerySchema,
  agentMessageRequestSchema,
  agentProfileRequestSchema,
  answeredQuerySchema,
  answerPermissionsRequestSchema,
  checkerRequestSchema,
  checkRequestSchema,
  chiefDraftRequestSchema,
  chiefRequestSchema,
  chiefTaskRequestSchema,
  continueTaskRequestSchema,
  departmentDraftRequestSchema,
  departmentSettingsSchema,
  displaySchema,
  environmentSpecSchema,
  improveTextRequestSchema,
  linkFolderRequestSchema,
  newDepartmentRequestSchema,
  onboardingSchema,
  profileRequestSchema,
  renameAgentRequestSchema,
  resumePausedRequestSchema,
  resumeSessionRequestSchema,
  reviewerRequestSchema,
  roomPositionSchema,
  sessionPageQuerySchema,
  startTaskRequestSchema,
  startTeamTaskRequestSchema,
  taskDefaultsRequestSchema,
  taskListQuerySchema,
  taskModeRequestSchema,
  taskSearchQuerySchema,
  teamSchema,
  userProfileSchema,
  workspaceRequestSchema,
} from "@office-town/contract";
import { listEnvironments, listHarnesses, readHarnessStatus } from "@office-town/harness";
import { z } from "zod";
import { accountRoutes } from "../accounts/routes.ts";
import { fileKindOf, resolveAttachments } from "../attachments/attachments.ts";
import { automationRoutes } from "../automations/routes.ts";
import { chiefOf, isChiefTask, removeChief, saveChief } from "../chief/chief.ts";
import { startChiefGoal, stopChiefGoal } from "../chief/goals.ts";
import type { ConnectorHub } from "../connectors/hub.ts";
import { connectorRoutes } from "../connectors/routes.ts";
import { draftChief } from "../drafts/chief.ts";
import { draftDepartments } from "../drafts/departments.ts";
import { improveText } from "../drafts/improve.ts";
import { stopDraft } from "../drafts/progress.ts";
import type { NameTask } from "../drafts/title.ts";
import { feedRoutes } from "../feed/routes.ts";
import type { MilestoneEdits } from "../goal/edits.ts";
import { goalRoutes } from "../goal/routes.ts";
import { libraryRoutes } from "../library/routes.ts";
import { destinationRoutes } from "../notify/destination-routes.ts";
import { type OutputServices, outputRoutes } from "../outputs/routes.ts";
import type { PriceList } from "../prices/prices.ts";
import { answerPermissions } from "../registry/answer-permissions.ts";
import type { DailyBackups } from "../store/daily-backups.ts";
import { RecordNotFoundError, TaskActiveError } from "../store/store.ts";
import { requireFolders, requireWorkspaceFolders } from "../task-folders.ts";
import { startSoloTask } from "../task-start.ts";
import { modelChangedByUser } from "../team/change-worker.ts";
import type { Checks } from "../team/checks.ts";
import {
  changeTeam,
  createDepartment,
  removeDepartment,
  updateDepartment,
} from "../team/departments.ts";
import { messageAgent } from "../team/direct-message.ts";
import { newAgentSettings, refuseGoneModels, teamSettings } from "../team/gone-models.ts";
import { setEfficient } from "../team/handover.ts";
import type { TeamContext } from "../team/members.ts";
import {
  continueTeam,
  deleteTask,
  markDone,
  resumeInTask,
  startTeamTask,
  stopAgent,
  stopTeam,
} from "../team/team-tasks.ts";
import type { UsagePauses } from "../team/usage-pause.ts";
import { workspaceUsage } from "../workspace-usage.ts";
import { backupRoutes } from "./backup-routes.ts";
import { RequestError } from "./errors.ts";
import { type HarnessStatuses, withSeenSignIn } from "./harness-statuses.ts";
import { installRoutes } from "./install-routes.ts";
import { type Unattended, unattendedRoutes } from "./unattended-routes.ts";

const isRunning = (session: { status: string }) =>
  session.status === "starting" || session.status === "running";

interface RouteRequest {
  // A path parameter; the router only calls a route when all of them are present.
  param(name: string): string;
  query: URLSearchParams;
  body(): Promise<unknown>;
  // The raw body, refused past `limit` bytes.
  bytes(limit: number): Promise<Buffer>;
  // The raw body as it arrives, for a file of any size.
  stream(): AsyncIterable<Uint8Array>;
}

export type Reply =
  | { status: 200 | 201; json: unknown }
  | { status: 200; text: string }
  | { status: 200; bytes: Buffer; type: string; headers?: Record<string, string> }
  | { status: 204 };

export interface Route {
  method: "GET" | "POST" | "PUT" | "DELETE";
  // Segments starting with ":" are parameters.
  path: string;
  reply(request: RouteRequest): Reply | Promise<Reply>;
}

const NO_CONTENT = { status: 204 } as const;

const sequenceSchema = z.coerce.number().int().positive();

// What the routes call on.
export interface ApiServices {
  team: TeamContext;
  connectors: ConnectorHub;
  pauses: UsagePauses;
  checks: Checks;
  milestones: MilestoneEdits;
  outputs: OutputServices;
  // API prices for the usage estimate; without them no estimate is given.
  prices: PriceList;
  // The providers' last status; without it the first ask reads them.
  statuses: HarnessStatuses;
  unattended: Unattended;
  backups: DailyBackups;
  // Names each task the user starts, beside it.
  nameTask: NameTask;
}

export function apiRoutes(services: ApiServices): Route[] {
  const { team, connectors, pauses, checks, milestones: edits, outputs, prices } = services;
  const { statuses, unattended, backups, nameTask } = services;
  const { registry, store, readCatalog } = team;
  return [
    ...accountRoutes(team, prices),
    ...backupRoutes(backups),
    ...installRoutes(),
    ...unattendedRoutes(store, unattended),
    ...automationRoutes(team, unattended),
    ...destinationRoutes(store, unattended.delivery),
    {
      method: "POST",
      path: "/accounts/:id/resume-paused",
      reply: async ({ param, body }) => {
        const { at } = resumePausedRequestSchema.parse(await body());
        await pauses.resume(param("id"), at);
        return NO_CONTENT;
      },
    },
    ...libraryRoutes(store),
    ...goalRoutes(store, edits),
    ...feedRoutes(store),
    ...outputRoutes(team, outputs),
    ...connectorRoutes(store, connectors),
    {
      method: "POST",
      path: "/tasks",
      reply: async ({ body }) => {
        const request = startTaskRequestSchema.parse(await body());
        refuseGoneModels(
          readCatalog,
          [newAgentSettings(store, request.agent)].flatMap((one) => one ?? []),
        );
        const session = await startSoloTask(team, request);
        nameTask(session.taskId, session.options.harness);
        return { status: 201, json: session };
      },
    },
    {
      method: "POST",
      path: "/tasks/team",
      reply: async ({ body }) => {
        const request = startTeamTaskRequestSchema.parse(await body());
        refuseGoneModels(readCatalog, teamSettings(store, request.team));
        const session = await startTeamTask(team, request);
        nameTask(session.taskId, session.options.harness);
        return { status: 201, json: session };
      },
    },
    {
      method: "POST",
      path: "/tasks/chief",
      reply: async ({ body }) => {
        const { goal, attachments, efficient, milestones, updates, sendResult } =
          chiefTaskRequestSchema.parse(await body());
        refuseGoneModels(
          readCatalog,
          [chiefOf(store)?.settings].flatMap((one) => one ?? []),
        );
        const detail = await startChiefGoal(team, goal, resolveAttachments(store, attachments), {
          efficient,
          milestones,
          updates,
          sendResult,
        });
        const chief = chiefOf(store);
        if (chief !== undefined) nameTask(detail.task.id, chief.settings.harness);
        return { status: 201, json: detail };
      },
    },
    {
      method: "GET",
      path: "/tasks",
      reply: ({ query }) => {
        const { limit, cursor, active } = taskListQuerySchema.parse(Object.fromEntries(query));
        if (active) {
          // A paused task waits on the user as much as a running one.
          const running = store.listActiveTasks();
          const paused = store
            .listPausedTasks()
            .filter((task) => !running.some(({ id }) => id === task.id));
          return { status: 200, json: { tasks: [...running, ...paused] } };
        }
        return {
          status: 200,
          json: store.listTasks(cursor === undefined ? { limit } : { limit, cursor }),
        };
      },
    },
    {
      method: "GET",
      path: "/tasks/search",
      reply: ({ query }) => ({
        status: 200,
        json: store.searchTasks(taskSearchQuerySchema.parse(Object.fromEntries(query))),
      }),
    },
    {
      method: "GET",
      path: "/tasks/:id",
      reply: ({ param }) => {
        const id = param("id");
        const task = store.getTask(id);
        if (task === undefined) throw new RecordNotFoundError("task");
        return { status: 200, json: { task, sessions: store.listSessions(id) } };
      },
    },
    {
      method: "DELETE",
      path: "/tasks/:id",
      // A chief's goal also waits for its pieces, or their results would reach no one.
      reply: async ({ param }) => {
        const pieceTasks = store
          .listPieces(param("id"))
          .flatMap((piece) => piece.pieceTaskId ?? []);
        if ([param("id"), ...pieceTasks].some((id) => store.listSessions(id).some(isRunning))) {
          throw new TaskActiveError();
        }
        await deleteTask(team, param("id"));
        return NO_CONTENT;
      },
    },
    {
      method: "POST",
      path: "/tasks/:id/stop",
      reply: async ({ param }) => {
        if (isChiefTask(store, param("id"))) await stopChiefGoal(team, param("id"));
        else await stopTeam(team, param("id"));
        unattended.stoppedLeads.close(param("id"));
        return NO_CONTENT;
      },
    },
    {
      method: "POST",
      path: "/tasks/:id/checks",
      reply: async ({ param, body }) => ({
        status: 201,
        json: await checks.start(param("id"), checkRequestSchema.parse(await body())),
      }),
    },
    {
      method: "GET",
      path: "/tasks/:id/checks",
      reply: ({ param }) => ({ status: 200, json: store.listChecks(param("id")) }),
    },
    {
      method: "GET",
      path: "/tasks/:id/plan",
      reply: ({ param }) => ({ status: 200, json: store.listPieces(param("id")) }),
    },
    {
      method: "GET",
      path: "/tasks/:id/delegations",
      reply: ({ param }) => ({ status: 200, json: store.listDelegations(param("id")) }),
    },
    {
      method: "POST",
      path: "/tasks/:id/reviewed",
      reply: async ({ param }) => {
        const task = store.getTask(param("id"));
        if (task === undefined) throw new RecordNotFoundError("task");
        if (task.state !== "ended" && task.state !== "idle") {
          throw new RequestError(
            409,
            "conflict",
            "Only finished or stopped work can be marked done.",
          );
        }
        return { status: 200, json: await markDone(team, task.id) };
      },
    },
    {
      method: "PUT",
      path: "/tasks/:id/options",
      // Efficient is taken at the next size check, and a handover under way finishes (D-94).
      // Milestones reach each agent at its next start, as an AI app reads its tools once. Send
      // result is read when the task ends. Progress updates off refuse at once, on reach the
      // agent at its next start (D-141).
      reply: async ({ param, body }) => {
        const { efficient, milestones, updates, sendResult } = taskModeRequestSchema.parse(
          await body(),
        );
        const taskId = param("id");
        const task = store.getTask(taskId);
        if (task === undefined) throw new RecordNotFoundError("task");
        if (efficient !== undefined) setEfficient(store, taskId, efficient);
        if (milestones !== undefined) await edits.setOn(taskId, milestones);
        if (updates !== undefined) store.setTaskUpdates(task.parentTaskId ?? taskId, updates);
        if (sendResult !== undefined) {
          if (task.origin !== undefined || task.parentTaskId !== undefined) {
            throw new RequestError(
              400,
              "invalid_request",
              "Only a task you started sends its result.",
            );
          }
          store.setTaskSendResult(taskId, sendResult);
        }
        return { status: 200, json: store.getTask(taskId) };
      },
    },
    {
      method: "POST",
      path: "/tasks/:id/continue",
      reply: async ({ param, body }) => {
        const { prompt, attachments } = continueTaskRequestSchema.parse(await body());
        const leadId = store.getTask(param("id"))?.leadAgentId;
        const lead = leadId === undefined ? undefined : store.getAgent(leadId);
        refuseGoneModels(readCatalog, lead === undefined ? [] : [lead.settings]);
        const given = resolveAttachments(store, attachments);
        return { status: 201, json: await continueTeam(team, param("id"), prompt, given) };
      },
    },
    {
      method: "POST",
      path: "/attachments",
      reply: async ({ query, stream }) => {
        const name = query.get("name")?.trim() ?? "";
        if (name === "") throw new RequestError(400, "invalid_request", "A file needs a name.");
        // No limit here: a Library file has none, and the app holds a message's files to theirs
        // (D-151).
        const file = await store.saveFileFrom({ ...fileKindOf(name), name }, stream());
        return { status: 201, json: file };
      },
    },
    {
      method: "POST",
      path: "/attachments/folder",
      reply: async ({ body }) => {
        const { path } = linkFolderRequestSchema.parse(await body());
        requireFolders([path]);
        return { status: 201, json: store.linkFolder(path) };
      },
    },
    {
      method: "GET",
      path: "/sessions/:id",
      reply: ({ param }) => {
        const session = store.getSession(param("id"));
        if (session === undefined) throw new RecordNotFoundError("session");
        return { status: 200, json: session };
      },
    },
    {
      method: "POST",
      path: "/sessions/:id/resume",
      reply: async ({ param, body }) => {
        const { prompt, attachments } = resumeSessionRequestSchema.parse(await body());
        const given = resolveAttachments(store, attachments);
        const session = store.getSession(param("id"));
        if (session === undefined) throw new RecordNotFoundError("session");
        const json = await resumeInTask(team, session, { text: prompt, attachments: given });
        return { status: 201, json };
      },
    },
    {
      method: "POST",
      path: "/sessions/:id/commands",
      reply: async ({ param, body }) => {
        const command = agentCommandSchema.parse(await body());
        // Answered by the core: the lead it asks about has ended (D-120).
        if (command.type === "answerRetry") {
          await unattended.stoppedLeads.answer(param("id"), command.requestId, command.answer);
        } else {
          await registry.send(param("id"), command);
        }
        return NO_CONTENT;
      },
    },
    {
      method: "POST",
      path: "/sessions/:id/stop",
      reply: async ({ param }) => {
        await stopAgent(team, param("id"));
        return NO_CONTENT;
      },
    },
    {
      method: "GET",
      path: "/sessions/:id/results/:sequence",
      reply: ({ param }) => ({
        status: 200,
        text: store.readOverflow(param("id"), sequenceSchema.parse(param("sequence"))),
      }),
    },
    {
      method: "GET",
      path: "/pending-requests",
      reply: () => ({ status: 200, json: store.listPendingRequests() }),
    },
    {
      method: "GET",
      path: "/answered-requests",
      reply: ({ query }) => {
        const request = answeredQuerySchema.parse({
          before: query.get("before") ?? undefined,
          type: query.get("type") ?? undefined,
          search: query.get("search") ?? undefined,
        });
        return { status: 200, json: store.answered.page(request) };
      },
    },
    {
      method: "POST",
      path: "/pending-requests/answer",
      reply: async ({ body }) => {
        const request = answerPermissionsRequestSchema.parse(await body());
        return { status: 200, json: await answerPermissions(registry, store, request) };
      },
    },
    {
      method: "GET",
      path: "/agents",
      reply: ({ query }) => {
        const { ids } = agentListQuerySchema.parse(Object.fromEntries(query));
        return {
          status: 200,
          json: ids.length === 0 ? store.listStandingAgents() : store.getAgents(ids),
        };
      },
    },
    {
      method: "GET",
      path: "/agents/:id",
      reply: ({ param }) => {
        const agent = store.getAgent(param("id"));
        if (agent === undefined) throw new RecordNotFoundError("agent");
        return { status: 200, json: agent };
      },
    },
    {
      method: "GET",
      path: "/agents/:id/sessions",
      reply: ({ param, query }) => {
        const { limit, before } = sessionPageQuerySchema.parse(Object.fromEntries(query));
        return {
          status: 200,
          json: store.listAgentSessions(
            param("id"),
            before === undefined ? { limit } : { limit, before },
          ),
        };
      },
    },
    {
      method: "POST",
      path: "/agents/:id/messages",
      reply: async ({ param, body }) => {
        const { text, taskId, attachments } = agentMessageRequestSchema.parse(await body());
        const given = resolveAttachments(store, attachments);
        const settings = store.getAgent(param("id"))?.settings;
        refuseGoneModels(readCatalog, settings === undefined ? [] : [settings]);
        await messageAgent(team, param("id"), text, taskId, given);
        return NO_CONTENT;
      },
    },
    {
      method: "PUT",
      path: "/agents/:id",
      reply: async ({ param, body }) => {
        const { colour, purpose, settings, autonomy } = agentProfileRequestSchema.parse(
          await body(),
        );
        // Read after the body, so a change made meanwhile is not written back.
        const agent = store.getAgent(param("id"));
        if (agent === undefined) throw new RecordNotFoundError("agent");
        const saved = store.updateAgent(agent.id, {
          ...agent,
          colour,
          purpose: purpose === "" ? undefined : purpose,
          settings,
          ...(autonomy === undefined ? {} : { autonomy }),
        });
        const { harness, model, effort } = agent.settings;
        if (
          settings.harness !== harness ||
          settings.model !== model ||
          settings.effort !== effort
        ) {
          await modelChangedByUser(team, saved);
        }
        return { status: 200, json: saved };
      },
    },
    {
      method: "PUT",
      path: "/agents/:id/name",
      reply: async ({ param, body }) => {
        const change = renameAgentRequestSchema.parse(await body());
        return { status: 200, json: store.renameAgent(param("id"), change) };
      },
    },
    {
      method: "GET",
      path: "/chief",
      reply: () => {
        const chief = chiefOf(store);
        if (chief === undefined) throw new RecordNotFoundError("agent");
        return { status: 200, json: chief };
      },
    },
    {
      method: "PUT",
      path: "/chief",
      reply: async ({ body }) => ({
        status: 200,
        json: saveChief(store, chiefRequestSchema.parse(await body()).settings),
      }),
    },
    {
      method: "DELETE",
      path: "/chief",
      reply: () => {
        removeChief(store);
        return NO_CONTENT;
      },
    },
    {
      method: "POST",
      path: "/drafts/departments",
      reply: async ({ body }) => ({
        status: 200,
        json: await draftDepartments(team, departmentDraftRequestSchema.parse(await body())),
      }),
    },
    {
      method: "POST",
      path: "/drafts/improve",
      reply: async ({ body }) => ({
        status: 200,
        json: await improveText(team, improveTextRequestSchema.parse(await body())),
      }),
    },
    {
      method: "POST",
      path: "/drafts/:id/stop",
      // The draft's own request then fails, and the app keeps its last finished version.
      reply: ({ param }) => {
        stopDraft(param("id"));
        return NO_CONTENT;
      },
    },
    {
      method: "POST",
      path: "/drafts/chief",
      reply: async ({ body }) => ({
        status: 200,
        json: await draftChief(team, chiefDraftRequestSchema.parse(await body())),
      }),
    },
    {
      method: "GET",
      path: "/departments",
      reply: () => ({ status: 200, json: store.listDepartments() }),
    },
    {
      method: "POST",
      path: "/departments",
      reply: async ({ body }) => ({
        status: 201,
        json: createDepartment(team, newDepartmentRequestSchema.parse(await body())),
      }),
    },
    {
      method: "PUT",
      path: "/departments/:id",
      reply: async ({ param, body }) => ({
        status: 200,
        json: updateDepartment(team, param("id"), departmentSettingsSchema.parse(await body())),
      }),
    },
    {
      method: "DELETE",
      path: "/departments/:id",
      // ?history=delete also deletes its tasks and the agents that worked on nothing else.
      reply: async ({ param, query }) => {
        await removeDepartment(team, param("id"), query.get("history") === "delete");
        return NO_CONTENT;
      },
    },
    {
      method: "PUT",
      path: "/departments/:id/team",
      reply: async ({ param, body }) => ({
        status: 200,
        json: await changeTeam(team, param("id"), teamSchema.parse(await body())),
      }),
    },
    {
      method: "POST",
      path: "/profiles",
      reply: async ({ body }) => ({
        status: 201,
        json: store.createProfile(profileRequestSchema.parse(await body())),
      }),
    },
    {
      method: "GET",
      path: "/profiles",
      reply: () => ({ status: 200, json: store.listProfiles() }),
    },
    {
      method: "GET",
      path: "/profiles/uses",
      reply: () => ({ status: 200, json: store.countProfileUses() }),
    },
    {
      method: "PUT",
      path: "/profiles/:id",
      reply: async ({ param, body }) => ({
        status: 200,
        json: store.updateProfile(param("id"), profileRequestSchema.parse(await body())),
      }),
    },
    {
      method: "DELETE",
      path: "/profiles/:id",
      reply: ({ param }) => {
        store.deleteProfile(param("id"));
        return NO_CONTENT;
      },
    },
    {
      method: "GET",
      path: "/reviewers",
      reply: () => ({ status: 200, json: store.listReviewers() }),
    },
    {
      method: "POST",
      path: "/reviewers",
      reply: async ({ body }) => ({
        status: 201,
        json: store.createReviewer(reviewerRequestSchema.parse(await body())),
      }),
    },
    {
      method: "PUT",
      path: "/reviewers/:id",
      reply: async ({ param, body }) => ({
        status: 200,
        json: store.updateReviewer(param("id"), reviewerRequestSchema.parse(await body())),
      }),
    },
    {
      method: "DELETE",
      path: "/reviewers/:id",
      reply: ({ param }) => {
        store.deleteReviewer(param("id"));
        return NO_CONTENT;
      },
    },
    {
      method: "POST",
      path: "/workspaces",
      reply: async ({ body }) => {
        const workspace = workspaceRequestSchema.parse(await body());
        requireWorkspaceFolders(workspace);
        return { status: 201, json: store.createWorkspace(workspace) };
      },
    },
    {
      method: "GET",
      path: "/workspaces",
      reply: () => ({ status: 200, json: store.listWorkspaces() }),
    },
    {
      method: "GET",
      path: "/workspaces/usage",
      reply: () => ({
        status: 200,
        json: store.listWorkspaces().map((workspace) => workspaceUsage(team, workspace)),
      }),
    },
    {
      method: "PUT",
      path: "/workspaces/:id",
      reply: async ({ param, body }) => {
        const workspace = workspaceRequestSchema.parse(await body());
        requireWorkspaceFolders(workspace);
        return { status: 200, json: store.updateWorkspace(param("id"), workspace) };
      },
    },
    {
      method: "DELETE",
      path: "/workspaces/:id",
      reply: ({ param }) => {
        store.deleteWorkspace(param("id"));
        return NO_CONTENT;
      },
    },
    {
      method: "GET",
      path: "/settings",
      reply: () => ({ status: 200, json: store.readSettings() }),
    },
    {
      method: "PUT",
      path: "/you",
      reply: async ({ body }) => {
        const you = userProfileSchema.parse(await body());
        store.saveSettings({ you });
        return { status: 200, json: you };
      },
    },
    {
      method: "PUT",
      path: "/onboarding",
      reply: async ({ body }) => {
        const onboarding = onboardingSchema.parse(await body());
        store.saveSettings({ onboarding });
        return { status: 200, json: onboarding };
      },
    },
    {
      method: "PUT",
      path: "/display",
      reply: async ({ body }) => {
        const display = displaySchema.parse(await body());
        store.saveSettings({ display });
        return { status: 200, json: display };
      },
    },
    {
      method: "PUT",
      path: "/checker",
      reply: async ({ body }) => {
        const { settings } = checkerRequestSchema.parse(await body());
        if (settings === undefined) store.clearSetting("checker");
        else store.saveSettings({ checker: settings });
        return { status: 204 };
      },
    },
    {
      method: "PUT",
      path: "/task-defaults",
      reply: async ({ body }) => {
        const { efficient, milestones, updates, autonomy } = taskDefaultsRequestSchema.parse(
          await body(),
        );
        store.saveSettings({
          ...(efficient === undefined ? {} : { efficientByDefault: efficient }),
          ...(milestones === undefined ? {} : { milestonesByDefault: milestones }),
          ...(updates === undefined ? {} : { updatesByDefault: updates }),
          ...(autonomy === undefined ? {} : { autonomyByDefault: autonomy }),
        });
        return { status: 204 };
      },
    },
    {
      method: "PUT",
      path: "/room-positions/:roomId",
      reply: async ({ param, body }) => {
        const roomId = param("roomId");
        if (roomId !== "chief" && store.getDepartment(roomId) === undefined) {
          throw new RecordNotFoundError("department");
        }
        const position = roomPositionSchema.parse(await body());
        const positions = store.readSettings().roomPositions ?? {};
        store.saveSettings({ roomPositions: { ...positions, [roomId]: position } });
        return NO_CONTENT;
      },
    },
    {
      method: "DELETE",
      path: "/room-positions/:roomId",
      reply: ({ param }) => {
        const positions = Object.entries(store.readSettings().roomPositions ?? {});
        const kept = positions.filter(([roomId]) => roomId !== param("roomId"));
        store.saveSettings({ roomPositions: Object.fromEntries(kept) });
        return NO_CONTENT;
      },
    },
    {
      method: "GET",
      path: "/harnesses",
      reply: () => ({ status: 200, json: listHarnesses() }),
    },
    {
      method: "GET",
      path: "/harnesses/status",
      reply: async ({ query }) => ({
        status: 200,
        json: await statuses.read({ fresh: query.get("fresh") === "true" }),
      }),
    },
    {
      method: "GET",
      path: "/harnesses/:harness/status",
      reply: async ({ param, query }) => {
        const environment = environmentSpecSchema.parse({
          kind: query.get("environment") ?? "native",
          distro: query.get("distro") ?? undefined,
        });
        // This computer's goes through the shared check, so its fresh status reaches every page.
        if (environment.kind === "native") {
          return { status: 200, json: await statuses.recheck(param("harness")) };
        }
        const status = await readHarnessStatus(param("harness"), environment);
        return { status: 200, json: withSeenSignIn(store, status, environment) };
      },
    },
    {
      method: "GET",
      path: "/environments",
      reply: async () => ({ status: 200, json: await listEnvironments() }),
    },
    {
      method: "GET",
      path: "/harnesses/:harness/catalog",
      reply: async ({ param, query }) => {
        const environment = environmentSpecSchema.parse({
          kind: query.get("environment") ?? "native",
          distro: query.get("distro") ?? undefined,
        });
        return { status: 200, json: await readCatalog(param("harness"), environment) };
      },
    },
    {
      method: "GET",
      path: "/limits",
      reply: () => ({ status: 200, json: store.listLimits() }),
    },
    {
      method: "GET",
      path: "/storage",
      reply: async () => ({
        status: 200,
        json: { ...(await store.size()), folder: team.dataFolder },
      }),
    },
  ];
}
