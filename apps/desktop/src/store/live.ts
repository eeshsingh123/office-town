import type {
  AgentRecord,
  Change,
  DelegationRecord,
  FeedPage,
  FeedPost,
  MilestoneRecord,
  PlanPiece,
  RoomPosition,
  TaskSearch,
  TaskSearchResult,
  TaskSummary,
} from "@office-town/contract";
import { useEffect } from "react";
import { api } from "../api/client.ts";
import { followEvents, replaySession, type StreamedEvent } from "../api/event-stream.ts";
import { applyEvents, emptyTrace, noLiveText } from "../trace/trace.ts";
import { useApp } from "./app-store.ts";
import { applyChanges, withoutTask } from "./changes.ts";
import { addTasks, applyToRecords, isOpen, waitingFrom } from "./records.ts";

const RETRY_MS = 2000;
const FLUSH_FALLBACK_MS = 100;
const REPLAY_GAP_MS = 50;
// Runs no screen shows that stay in memory once they have ended, so going back is instant.
// Enough for every run of a large team task: one with fewer kept loaded again at each click.
const KEPT_ENDED_TRACES = 40;

let queue: StreamedEvent[] = [];
let changes: Change[] = [];
let scheduled = false;
let cancelFlush = () => {};
// Change frames are never replayed, so those arriving during a refresh are held and applied on top.
let refreshing = 0;
// Applied once the replay is in.
const loading = new Map<string, StreamedEvent[]>();
// Applied once its record is known.
const discovering = new Map<string, StreamedEvent[]>();
// How many screens show each session's trace.
const watched = new Map<string, number>();
// Oldest first.
let unwatched: string[] = [];
// Replays run one at a time: the browser allows only six connections to the core (D-32).
let replays = Promise.resolve();

// Called once, when the page loads: a second call would open a second stream.
export function connect(): void {
  let wasOffline = false;
  let following = false;
  const onStatus = (status: "connecting" | "live" | "offline") => {
    useApp.setState({ connection: status });
    if (status === "offline") wasOffline = true;
    // A core restarted meanwhile has marked its agents interrupted without an event.
    if (status === "live" && wasOffline) {
      wasOffline = false;
      void refreshAfterDrop();
    }
  };
  // Tried until it works or the connection drops again, which starts it afresh.
  const refreshAfterDrop = async (): Promise<void> => {
    try {
      await refresh();
    } catch (error) {
      console.error("Could not refresh; retrying.", error);
      setTimeout(() => {
        if (!wasOffline) void refreshAfterDrop();
      }, RETRY_MS);
    }
  };
  const follow = (after: number) => {
    following = true;
    followEvents({ after, onEvent: enqueue, onChange: enqueueChange, onStatus });
  };
  const open = async (): Promise<void> => {
    try {
      await refresh(following ? undefined : follow);
    } catch (error) {
      console.warn("The core is not reachable yet; retrying.", error);
      useApp.setState({ connection: "offline" });
      setTimeout(open, RETRY_MS);
    }
  };
  void open();
}

// The waiting list is read first and a new stream opens at its position, so nothing is missed.
async function refresh(openStream?: (after: number) => void): Promise<void> {
  refreshing += 1;
  try {
    await readAll(openStream);
  } finally {
    refreshing -= 1;
    if (refreshing === 0 && (queue.length > 0 || changes.length > 0)) schedule();
  }
}

// Posts older than everything in `page`, which a fresh read of the newest page leaves as they were.
function olderThan(feed: Record<string, FeedPost>, page: FeedPage): Record<string, FeedPost> {
  const oldest = page.posts.at(-1);
  if (!page.more || oldest === undefined) return {};
  return Object.fromEntries(
    Object.entries(feed).filter(([, post]) => post.createdAt < oldest.createdAt),
  );
}

async function readAll(openStream: ((after: number) => void) | undefined): Promise<void> {
  const waiting = await api.listPendingRequests();
  openStream?.(waiting.position);
  const [
    page,
    active,
    harnesses,
    agents,
    departments,
    limits,
    accounts,
    settings,
    library,
    connectors,
    outputs,
    places,
    feed,
  ] = await Promise.all([
    api.listTasks(),
    api.listActiveTasks(),
    api.listHarnesses(),
    api.listAgents(),
    api.listDepartments(),
    api.listLimits(),
    api.listAccounts(),
    api.readSettings(),
    api.listLibrary(),
    api.listConnectors(),
    api.listOutputs(),
    api.listDestinations(),
    api.feed(),
  ]);
  // One still held as open that neither list has may have been interrupted by a restart; read it again.
  const listed = new Set([...page.tasks, ...active.tasks].map((task) => task.id));
  const stale = new Set(
    Object.values(useApp.getState().sessions)
      .filter((session) => isOpen(session) && !listed.has(session.taskId))
      .map((session) => session.taskId),
  );
  const reread = await Promise.all([...stale].map(readTask));
  const tasks = [...page.tasks, ...active.tasks, ...reread];
  // Launch reads the standing team; the rest only as loaded records name them. Read again after
  // a reconnect, the ones already held are read afresh too, as changes may have been missed.
  const standing = new Set(agents.map((agent) => agent.id));
  const held = new Set(Object.keys(useApp.getState().agents));
  const named = new Set(
    [
      ...held,
      ...agentsOf(tasks),
      ...outputs.map((output) => output.agentId),
      ...library.flatMap((item) => [
        ...item.givenTo.agentIds,
        ...(item.addedByAgentId === undefined ? [] : [item.addedByAgentId]),
      ]),
      ...connectors.flatMap((connector) => connector.audience.agentIds),
      ...feed.posts.flatMap((post) => (post.by.kind === "agent" ? [post.by.agentId] : [])),
    ].filter((id) => !standing.has(id)),
  );
  const [delegations, pieces, milestones, more] = await Promise.all([
    readDelegations(tasks),
    readPlans(tasks, settings.chiefAgentId),
    readMilestones(tasks),
    fetchAgents([...named]),
  ]);
  useApp.setState((state) => ({
    harnesses,
    chiefId: settings.chiefAgentId,
    roomPositions: settings.roomPositions ?? {},
    you: settings.you,
    // Someone who used the app before setup existed has nothing to set up.
    onboarding: settings.onboarding ?? { setupDone: tasks.length > 0 || agents.length > 0 },
    display: settings.display ?? {},
    notifications: settings.notifications ?? {},
    places: byId(places),
    updates: { routes: settings.updateRoutes ?? {}, resultPlaces: settings.resultPlaces ?? [] },
    efficientByDefault: settings.efficientByDefault === true,
    milestonesByDefault: settings.milestonesByDefault === true,
    checker: settings.checker,
    updatesByDefault: settings.updatesByDefault === true,
    autonomyByDefault: settings.autonomyByDefault,
    feedSeenAt: settings.feedSeenAt,
    suggestions: settings.suggestions !== false,
    // The newest page replaces the posts it covers, so one removed while away is gone; older
    // pages read before stay.
    feed: { ...olderThan(state.feed, feed), ...byId(feed.posts) },
    // One removed meanwhile is gone; one that arrived during the read stays.
    agents: {
      ...Object.fromEntries(Object.entries(state.agents).filter(([id]) => !held.has(id))),
      ...byId(more),
      ...byId(agents),
    },
    departments: byId(departments),
    delegations: byId(delegations),
    pieces: byId(pieces),
    milestones: byId(milestones),
    limits: Object.fromEntries(limits.map((account) => [account.accountId, account])),
    accounts,
    library: byId(library),
    connectors: byId(connectors),
    outputs: byId(outputs),
    ...addTasks(state, tasks),
    waiting: waitingFrom(waiting.requests),
  }));
  for (const { event } of waiting.requests) {
    if (useApp.getState().sessions[event.sessionId] === undefined) discover(event.sessionId);
  }
  watchActive(tasks);
}

// An ended task has none at work.
async function readDelegations(tasks: readonly TaskSummary[]): Promise<DelegationRecord[]> {
  const teams = tasks.filter((task) => task.leadAgentId !== undefined && task.state !== "ended");
  const ids = [...new Set(teams.map((task) => task.id))];
  return (await Promise.all(ids.map(api.listDelegations))).flat();
}

// The floor shows the goals at work; an ended one's are read when it is opened (D-95).
async function readMilestones(tasks: readonly TaskSummary[]): Promise<MilestoneRecord[]> {
  const ids = [
    ...new Set(
      tasks
        .filter((task) => task.milestones === true && task.state !== "ended")
        .map((task) => task.id),
    ),
  ];
  return (await Promise.all(ids.map(api.listMilestones))).flat();
}

// An ended goal has no piece left to run.
const FINISHED_PLANS = 20;

async function readPlans(
  tasks: readonly TaskSummary[],
  chiefAgentId: string | undefined,
): Promise<PlanPiece[]> {
  if (chiefAgentId === undefined) return [];
  const goals = tasks.filter((task) => task.leadAgentId === chiefAgentId);
  // Every open goal, and the newest finished ones so their parts read by name.
  const finished = goals
    .filter((task) => task.state === "ended")
    .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, FINISHED_PLANS);
  const open = goals.filter((task) => task.state !== "ended");
  const ids = [...new Set([...open, ...finished].map((task) => task.id))];
  return (await Promise.all(ids.map(api.getPlan))).flat();
}

async function readTask(taskId: string): Promise<TaskSummary> {
  const { task, sessions } = await api.getTask(taskId);
  return { ...task, sessions };
}

// So a long list of ids still fits in one address.
const AGENTS_PER_READ = 100;

async function fetchAgents(ids: readonly string[]): Promise<AgentRecord[]> {
  const reads: Promise<AgentRecord[]>[] = [];
  for (let start = 0; start < ids.length; start += AGENTS_PER_READ) {
    reads.push(api.listAgents(ids.slice(start, start + AGENTS_PER_READ)));
  }
  return (await Promise.all(reads)).flat();
}

// Those named that the app does not know yet, such as one just made or one of an older task.
async function readAgents(ids: Iterable<string>): Promise<AgentRecord[]> {
  const known = useApp.getState().agents;
  return fetchAgents([...new Set(ids)].filter((id) => known[id] === undefined));
}

// For records the app reads apart from tasks, such as a connector's calls.
export async function knowAgents(ids: Iterable<string>): Promise<void> {
  const agents = await readAgents(ids);
  if (agents.length === 0) return;
  useApp.setState((state) => ({ agents: { ...state.agents, ...byId(agents) } }));
}

const agentsOf = (tasks: readonly TaskSummary[]) =>
  tasks.flatMap((task) => task.sessions.map((session) => session.agentId));

export function keepAgent(agent: AgentRecord): void {
  useApp.setState((state) => ({ agents: { ...state.agents, [agent.id]: agent } }));
}

const byId = <T extends { id: string }>(records: readonly T[]): Record<string, T> =>
  Object.fromEntries(records.map((record) => [record.id, record]));

function watchActive(tasks: readonly TaskSummary[]): void {
  for (const session of tasks.flatMap((task) => task.sessions)) {
    if (isOpen(session)) loadTrace(session.id);
  }
}

// Such as one it just started.
export async function track(taskId: string): Promise<void> {
  const summary = await readTask(taskId);
  const agents = await readAgents(agentsOf([summary]));
  useApp.setState((state) => ({
    ...addTasks(state, [summary]),
    agents: { ...state.agents, ...byId(agents) },
  }));
  watchActive([summary]);
}

// Moves at once; a failed save puts the room back.
export async function placeRoom(roomId: string, position: RoomPosition): Promise<void> {
  const before = useApp.getState().roomPositions[roomId];
  useApp.setState((state) => ({ roomPositions: { ...state.roomPositions, [roomId]: position } }));
  try {
    await api.saveRoomPosition(roomId, position);
  } catch (error) {
    useApp.setState((state) => {
      const { [roomId]: _, ...others } = state.roomPositions;
      return { roomPositions: before === undefined ? others : { ...others, [roomId]: before } };
    });
    throw error;
  }
}

// Every dragged room back in its automatic place; a failed save puts the rooms back.
export async function arrangeRooms(): Promise<void> {
  const before = useApp.getState().roomPositions;
  useApp.setState({ roomPositions: {} });
  try {
    for (const roomId of Object.keys(before)) await api.forgetRoomPosition(roomId);
  } catch (error) {
    useApp.setState({ roomPositions: before });
    throw error;
  }
}

export async function deleteTask(taskId: string): Promise<void> {
  await api.deleteTask(taskId);
  useApp.setState((state) => withoutTask(state, taskId));
}

// Adds the tasks the app does not follow yet; the stream keeps those it does current.
export async function searchTasks(search: Partial<TaskSearch>): Promise<TaskSearchResult> {
  const result = await api.searchTasks(search);
  const known = useApp.getState().tasks;
  const agents = await readAgents(
    agentsOf(result.tasks.filter((task) => known[task.id] === undefined)),
  );
  useApp.setState((state) => ({
    ...addTasks(
      state,
      result.tasks.filter((task) => state.tasks[task.id] === undefined),
    ),
    agents: { ...state.agents, ...byId(agents) },
  }));
  return result;
}

function discover(sessionId: string, streamed?: StreamedEvent): void {
  const buffer = discovering.get(sessionId);
  if (buffer !== undefined) {
    if (streamed !== undefined) buffer.push(streamed);
    return;
  }
  discovering.set(sessionId, streamed === undefined ? [] : [streamed]);
  api
    .getSession(sessionId)
    .then((session) => track(session.taskId))
    .then(() => {
      const events = discovering.get(sessionId) ?? [];
      useApp.setState((state) => applyToRecords(state, events));
    })
    .catch((error: unknown) => console.error(`Could not load session ${sessionId}.`, error))
    .finally(() => discovering.delete(sessionId));
}

// Loads the traces while a screen shows them; ended ones it no longer shows are dropped in time.
export function useTraces(sessionIds: readonly string[]): void {
  const key = sessionIds.join();
  useEffect(() => {
    const ids = key === "" ? [] : key.split(",");
    for (const id of ids) {
      watched.set(id, (watched.get(id) ?? 0) + 1);
      unwatched = unwatched.filter((known) => known !== id);
      loadTrace(id);
    }
    return () => {
      for (const id of ids) {
        const left = (watched.get(id) ?? 1) - 1;
        if (left > 0) watched.set(id, left);
        else {
          watched.delete(id);
          unwatched.push(id);
        }
      }
      // After the next effect, so a screen that only changes its list keeps what it still shows.
      queueMicrotask(dropEndedTraces);
    };
  }, [key]);
}

// Live ones stay: their events keep arriving. So do ended ones left most recently.
function dropEndedTraces(): void {
  const { traces, sessions } = useApp.getState();
  const recent = new Set(unwatched.slice(-KEPT_ENDED_TRACES));
  const drop = Object.keys(traces).filter((id) => {
    const session = sessions[id];
    return !watched.has(id) && !recent.has(id) && (session === undefined || !isOpen(session));
  });
  if (drop.length === 0) return;
  unwatched = unwatched.filter((id) => !drop.includes(id));
  useApp.setState((state) => {
    const traces = { ...state.traces };
    const liveText = { ...state.liveText };
    const traceErrors = { ...state.traceErrors };
    for (const id of drop) {
      delete traces[id];
      delete liveText[id];
      delete traceErrors[id];
    }
    return { traces, liveText, traceErrors };
  });
}

export function loadTrace(sessionId: string): void {
  if (useApp.getState().traces[sessionId] !== undefined || loading.has(sessionId)) return;
  loading.set(sessionId, []);
  replays = replays.then(async () => {
    try {
      const events = [...(await replaySession(sessionId)), ...(loading.get(sessionId) ?? [])];
      const { trace } = applyEvents(emptyTrace(sessionId), noLiveText, events);
      useApp.setState((state) => {
        const { [sessionId]: _, ...traceErrors } = state.traceErrors;
        const { [sessionId]: __, ...liveText } = state.liveText;
        return { traces: { ...state.traces, [sessionId]: trace }, liveText, traceErrors };
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      useApp.setState((state) => ({ traceErrors: { ...state.traceErrors, [sessionId]: message } }));
    } finally {
      loading.delete(sessionId);
    }
  });
}

// For a slow read behind a chat: the browser's few connections to the core go to the chat first.
export async function afterReplays(): Promise<void> {
  do {
    await replays;
    // A chat asks for its older runs once it has the newer ones.
    await new Promise((resolve) => setTimeout(resolve, REPLAY_GAP_MS));
  } while (loading.size > 0);
}

function enqueue(streamed: StreamedEvent): void {
  queue.push(streamed);
  schedule();
}

function enqueueChange(change: Change): void {
  for (const listener of changeListeners) listener(change);
  // Read only by the box that follows it, never kept in the store.
  if (change.type === "draft.progress") return;
  changes.push(change);
  schedule();
}

const changeListeners = new Set<(change: Change) => void>();

// Each change as it comes, for what the store keeps no copy of, such as a notice. A reconnect does
// not repeat the ones missed.
export function onChange(listener: (change: Change) => void): () => void {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

function schedule(): void {
  if (scheduled) return;
  scheduled = true;
  // A window that is hidden or covered gets no animation frames, yet its agents keep working.
  const frame = requestAnimationFrame(flush);
  const timer = setTimeout(flush, FLUSH_FALLBACK_MS);
  cancelFlush = () => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
  };
}

// Changes go first: they replace whole records, then events apply to the sessions they touch (D-37).
function flush(): void {
  cancelFlush();
  scheduled = false;
  if (refreshing > 0) return;
  const events = queue;
  queue = [];
  const state = applyChanges(useApp.getState(), changes);
  changes = [];
  const forTraces = new Map<string, StreamedEvent[]>();
  for (const streamed of events) {
    const sessionId = streamed.event.sessionId;
    if (state.sessions[sessionId] === undefined) {
      discover(sessionId, streamed);
      continue;
    }
    const buffer = loading.get(sessionId);
    if (buffer !== undefined) {
      // Text fragments are dropped while a replay loads: its stored text replaces them anyway.
      if (streamed.position !== undefined) buffer.push(streamed);
      continue;
    }
    if (state.traces[sessionId] === undefined) {
      loadTrace(sessionId);
      continue;
    }
    const batch = forTraces.get(sessionId) ?? [];
    batch.push(streamed);
    forTraces.set(sessionId, batch);
  }
  // Copied only when one changes, so a text fragment leaves every view of the traces alone.
  let traces = state.traces;
  let liveText = state.liveText;
  for (const [sessionId, batch] of forTraces) {
    const trace = traces[sessionId];
    if (trace === undefined) continue;
    const live = liveText[sessionId] ?? noLiveText;
    const next = applyEvents(trace, live, batch);
    if (next.trace !== trace) traces = { ...traces, [sessionId]: next.trace };
    if (next.live !== live) liveText = { ...liveText, [sessionId]: next.live };
  }
  useApp.setState({ ...state, ...applyToRecords(state, events), traces, liveText });
  // A window left on Home or in the tray for days keeps only the traces a screen shows.
  if (events.some(({ event }) => event.type === "session.ended")) dropEndedTraces();
}
