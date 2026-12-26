import { randomUUID } from "node:crypto";
import type { DestinationKind } from "@office-town/contract";
import { permissionModeOf } from "./agents/options.ts";
import { HarnessStatuses } from "./api/harness-statuses.ts";
import { startApiServer } from "./api/server.ts";
import { imageSight } from "./attachments/attachments.ts";
import { startAutomations } from "./automations/automations.ts";
import { proposeSchedule } from "./automations/propose-schedule.ts";
import { keepNotes, reportNothingNew } from "./automations/run-tools.ts";
import { autonomyGuard } from "./autonomy/policy.ts";
import { messageLead } from "./chief/message-lead.ts";
import { proposePlan } from "./chief/propose-plan.ts";
import { Scheduler } from "./chief/scheduler.ts";
import { appsOf } from "./connectors/access.ts";
import { ConnectorHub } from "./connectors/hub.ts";
import type { Secrets } from "./connectors/secrets.ts";
import { imageDescriber } from "./drafts/image-description.ts";
import { type NameTask, titlesFor } from "./drafts/title.ts";
import { postUpdate } from "./feed/post-update.ts";
import { ProgressMarks, postProgress } from "./feed/progress.ts";
import { FeedProjector } from "./feed/projector.ts";
import { cutOffChecks } from "./goal/cut-off.ts";
import { MilestoneEdits } from "./goal/edits.ts";
import { keepGoing } from "./goal/keep-going.ts";
import { MilestoneChecks } from "./goal/milestone-checks.ts";
import { goalTools } from "./goal/tools.ts";
import { referenceOf } from "./library/library.ts";
import { addToLibrary, changeLibrary } from "./library/library-tools.ts";
import { followLibraryUses } from "./library/library-uses.ts";
import { Notifier } from "./notify/notifier.ts";
import { Outbox } from "./notify/outbox.ts";
import { TelegramLink } from "./notify/telegram-link.ts";
import { PreviewServer } from "./outputs/preview-server.ts";
import { showResult } from "./outputs/show-result.ts";
import { TaskFiles } from "./outputs/task-files.ts";
import { PriceList } from "./prices/prices.ts";
import { SessionActivity } from "./registry/activity.ts";
import { stopIdleAgents } from "./registry/idle-stop.ts";
import { type HarnessSessionFactory, SessionRegistry } from "./registry/session-registry.ts";
import { safely } from "./safely.ts";
import { DailyBackups } from "./store/daily-backups.ts";
import type { Store } from "./store/store.ts";
import { clearEmptyScratchFolders } from "./task-folders.ts";
import type { CachedCatalogs } from "./team/catalogs.ts";
import { applyModelsAfterTurns, changeWorker } from "./team/change-worker.ts";
import { removeAllSandboxes } from "./team/check-sandbox.ts";
import { Checks } from "./team/checks.ts";
import { delegate, teamStatus } from "./team/delegate.ts";
import { Handovers } from "./team/handover.ts";
import { StoppedLeads } from "./team/lead-stopped.ts";
import { proposeChange } from "./team/propose-change.ts";
import { proposeTeam } from "./team/propose-team.ts";
import { QuietWorkers } from "./team/quiet-workers.ts";
import { recoverLeads, reportResults, wakeAfterSubAgents } from "./team/results.ts";
import { SharedFiles } from "./team/shared-files.ts";
import { resumeWork, stopWork } from "./team/stop-work.ts";
import { StoppedTasks } from "./team/stopped-tasks.ts";
import { TaskStates } from "./team/task-state.ts";
import { UsagePauses } from "./team/usage-pause.ts";
import { cleanUpWorktrees } from "./team/worktrees.ts";
import { askUser } from "./tools/ask-user.ts";
import { startToolServer } from "./tools/tool-server.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface CoreOptions {
  store: Store;
  dataFolder: string;
  secrets: Secrets;
  createSession: HarnessSessionFactory;
  readCatalog: CachedCatalogs;
  // What pages and the API need to prove they are the app's own.
  token: string;
  port: number;
  // Ends the core so the app starts it again, such as on a restored copy.
  restart: () => void;
  // Names each task beside it; titles are written by a model unless another is given.
  nameTask?: NameTask;
  handOverAt?: number;
  idleAfterMs?: number;
  // Where services such as Telegram answer, when not at their own address.
  bases?: Partial<Record<DestinationKind, string>>;
}

export type Core = Awaited<ReturnType<typeof startCore>>;

// Everything the core is made of, in the order it depends on each other. The servers must start;
// a clean-up or a catch-up that fails is logged, and the app opens without it.
export async function startCore(options: CoreOptions) {
  const { store, dataFolder, secrets, createSession, readCatalog, token, port, bases } = options;
  const { handOverAt, idleAfterMs, restart } = options;
  const prices = new PriceList();
  const statuses = new HarnessStatuses(store, readCatalog);
  const backups = new DailyBackups(store, dataFolder, restart);
  const taskStates = new TaskStates(store);
  // Files picked but never sent are kept a day, in case the message is still being written.
  await safely("Could not clear the files that were never sent.", () =>
    store.deleteUnsentAttachments(new Date(Date.now() - DAY_MS)),
  );
  await safely("Could not clear the tasks that never started.", () => store.deleteUnstartedTasks());
  const toolServer = await startToolServer(store);
  const registry = new SessionRegistry(store, {
    createSession,
    tools: toolServer,
    guard: autonomyGuard(store),
    permissionModeOf: (agentId) => permissionModeOf(store, agentId),
    seesImages: imageSight(readCatalog),
    describeImages: imageDescriber({ store, readCatalog, dataFolder, createSession }),
    referenceOf: referenceOf(store),
    appsOf: appsOf(store),
    appGuard: (session, request) => connectors.providerApps.decide(session, request),
  });
  followLibraryUses(registry, store);
  const team = { store, registry, readCatalog, dataFolder, createSession };
  const activity = new SessionActivity(registry);
  const stopIdle = stopIdleAgents(registry, store, activity, idleAfterMs);
  const handovers = new Handovers(team, activity, handOverAt === undefined ? {} : { handOverAt });
  const connectors = new ConnectorHub(store, registry, secrets, (sessionId) =>
    handovers.allow(sessionId),
  );
  toolServer.offerApps({
    hub: connectors.gateway.hubTools(),
    endpointOf: (slug) => connectors.gateway.endpointOf(slug),
  });
  reportResults(team, activity, (sessionId) => handovers.isHandingOver(sessionId));
  wakeAfterSubAgents(team, activity, (sessionId) => handovers.isHandingOver(sessionId));
  const outbox = new Outbox(store, secrets, bases);
  const notifier = new Notifier(store, registry, outbox);
  const feed = new FeedProjector(store, registry);
  // What earns each task its next progress update (D-141).
  new ProgressMarks(store, registry);
  const stoppedLeads = new StoppedLeads(team);
  recoverLeads(team, activity, stoppedLeads);
  const checks = new Checks(team);
  const milestoneChecks = new MilestoneChecks(team, checks);
  keepGoing(team, activity, (sessionId) => handovers.isHandingOver(sessionId));
  applyModelsAfterTurns(team, activity, (sessionId) => handovers.isHandingOver(sessionId));
  const quiet = new QuietWorkers(team, activity);
  const sharedFiles = new SharedFiles(team);
  taskStates.follow(registry, (sessionId) => (activity.of(sessionId)?.subAgents.size ?? 0) > 0);
  const pauses = new UsagePauses(team);
  cleanUpWorktrees(team);
  await safely("Could not clear empty Scratch folders.", () => clearEmptyScratchFolders(store));
  const milestones = new MilestoneEdits(team);
  // No checker survives a restart, and neither does its sandbox (D-73).
  for (const taskId of store.listTasksUnderCheck()) cutOffChecks(store, taskId);
  await safely("Could not clear the folders of old checks.", () =>
    removeAllSandboxes(store, dataFolder),
  );
  const scheduler = new Scheduler(team);
  const nameTask = options.nameTask ?? titlesFor(team);
  const {
    runner,
    queue,
    watch,
    checks: agentChecks,
    suggestions,
  } = startAutomations(team, notifier, stoppedLeads, nameTask, randomUUID(), {
    shared: sharedFiles,
    keysOf: (id) => connectors.keysOf(id),
  });
  toolServer.offer([
    askUser(registry),
    proposeTeam(team),
    delegate(team),
    teamStatus(team, activity, quiet),
    stopWork(team, activity),
    resumeWork(team),
    changeWorker(team),
    proposeChange(team),
    ...goalTools(team, milestoneChecks),
    handovers.tool(),
    checks.writeChecklistTool(),
    checks.proposeChecksTool(),
    checks.reportCheckTool(),
    proposePlan(team, scheduler),
    messageLead(team),
    addToLibrary(team),
    changeLibrary(team),
    connectors.asks.tool(),
    showResult(team),
    proposeSchedule(team, runner, suggestions),
    agentChecks.tool(),
    reportNothingNew(store),
    keepNotes(store),
    postUpdate(store),
    postProgress(store),
  ]);
  // After a restart, queued work may be free to start.
  void scheduler.advance();
  await safely("Could not bring the Feed up to date.", () => feed.start());
  const stoppedTasks = new StoppedTasks(team, queue);
  await safely("Could not tell the user what was cut off.", () => stoppedTasks.announce(notifier));
  const telegram = new TelegramLink(store, outbox, bases?.telegram);
  await safely("Could not send what waited.", () => outbox.start());
  const preview = await PreviewServer.start();
  const ownPorts = new Set([preview.port, Number(new URL(toolServer.url).port)]);
  const server = await startApiServer({
    team,
    connectors,
    pauses,
    checks,
    milestones,
    outputs: { preview, files: new TaskFiles(store), ownPorts },
    prices,
    statuses,
    backups,
    unattended: {
      stoppedLeads,
      stoppedTasks,
      runner,
      checks: agentChecks,
      suggestions,
      delivery: { outbox, telegram },
    },
    nameTask,
    token,
    port,
  });
  ownPorts.add(Number(new URL(server.url).port));
  backups.start();

  const close = async (): Promise<void> => {
    statuses.stop();
    stopIdle();
    quiet.stop();
    notifier.stop();
    feed.stop();
    telegram.stop();
    outbox.stop();
    queue.stop();
    watch.stop();
    runner.stop();
    await backups.stop();
    await server.close();
    await preview.close();
    try {
      await registry.close();
    } finally {
      await toolServer.close();
      await connectors.close();
      store.close();
    }
  };
  return { team, toolServer, connectors, scheduler, runner, prices, statuses, server, close };
}
