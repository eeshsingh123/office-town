import type {
  Account,
  AccountLimits,
  AgentRecord,
  Audience,
  CheckRecord,
  ConnectorRecord,
  DelegationRecord,
  DepartmentRecord,
  DestinationRecord,
  Display,
  EverydayAutonomy,
  FeedPost,
  HarnessDescription,
  HarnessStatus,
  LibraryItem,
  MilestoneRecord,
  Notifications,
  Onboarding,
  OutputRecord,
  PlanPiece,
  ProfileRecord,
  RoleSettings,
  RoomPosition,
  Updates,
  UserProfile,
  WorkspaceRecord,
} from "@office-town/contract";
import { create } from "zustand";
import type { StreamStatus } from "../api/event-stream.ts";
import type { LiveText, Trace } from "../trace/trace.ts";
import type { Records } from "./records.ts";

// The office may open with a department's room in view.
export type View =
  | { name: "home" }
  | { name: "office"; room?: string }
  // Text handed over, as from Ctrl+K or a tutorial. Who does it is set by startNewTask.
  | {
      name: "new-task";
      prompt?: string;
      // A tutorial's task goes to an assistant.
      who?: "one";
      // Fills the form in from this template.
      templateId?: string;
      // A starter job was just put in the box: the cursor goes to its first blank.
      starter?: string;
    }
  // Home's box hands over a description to draft at once; "by hand" opens on the team step.
  | { name: "new-department"; describe?: string; byHand?: boolean }
  | { name: "team" }
  // Set up or edit the chief; once it exists, its page.
  | { name: "chief"; edit?: boolean }
  | { name: "needs-you" }
  | { name: "feed" }
  // `startedBy` opens it filtered to "you" or an automation's runs.
  | { name: "tasks"; startedBy?: string }
  | { name: "automations" }
  | { name: "automation"; automationId: string }
  // `edit` opens an automation's steps; `describe` is drafted at once; `recipe` fills them.
  | {
      name: "new-automation";
      edit?: string;
      describe?: string;
      suggestion?: string;
      recipe?: string;
    }
  | { name: "templates" }
  | { name: "workspaces" }
  | { name: "providers" }
  | { name: "provider"; harness: string }
  // `connect` opens the sheet for that app at once, for the departments and agents in `audience`.
  | { name: "connectors"; connect?: string; audience?: Audience; place?: string }
  | { name: "connector"; connectorId: string }
  | { name: "usage" }
  | { name: "workspace"; workspaceId: string; tab?: "library" }
  | { name: "you" }
  // A section opens scrolled to, such as from Ctrl K.
  | { name: "settings"; section?: string }
  | { name: "help" }
  // `member` opens that agent in the team editor, or "new" adds one.
  | { name: "department"; departmentId: string; member?: string }
  // `output` opens that result in the task's Outputs (M8).
  | { name: "task"; taskId: string; tab?: "outputs"; output?: string };

// A screen to go back to, with the office selection it had.
export interface Visit {
  view: View;
  selection: string[];
}

export interface AppState extends Records {
  connection: StreamStatus;
  harnesses: HarnessDescription[];
  // Whether each is installed and signed in on this computer; undefined until checked (D-76).
  harnessStatuses: Record<string, HarnessStatus> | undefined;
  agents: Record<string, AgentRecord>;
  departments: Record<string, DepartmentRecord>;
  // Of every team task that has not ended, and each one made since.
  delegations: Record<string, DelegationRecord>;
  // Of the tasks whose checks were read, and each one made since (D-73).
  checks: Record<string, CheckRecord>;
  // Results agents showed: the latest across tasks, and each one shown since (M8).
  outputs: Record<string, OutputRecord>;
  // Of every chief goal that has not ended, and each piece made since.
  pieces: Record<string, PlanPiece>;
  // By account id.
  limits: Record<string, AccountLimits>;
  // The default logins first, then the ones the user added (D-61).
  accounts: Account[];
  // Loaded for every agent at work and for each session the user opens (D-37).
  traces: Record<string, Trace>;
  // By session, beside its trace.
  liveText: Record<string, LiveText>;
  traceErrors: Record<string, string>;
  view: View;
  // Kept while the user looks at a trace.
  selection: string[];
  // Memory only: a restart starts on Home.
  back: Visit[];
  forward: Visit[];
  chiefId: string | undefined;
  // `at` makes a repeat count.
  focus: { agentId: string; at: number } | undefined;
  // By department id or "chief".
  roomPositions: Record<string, RoomPosition>;
  // The user's own profile; undefined until they save one.
  you: UserProfile | undefined;
  // Saved templates, by name; undefined until loaded.
  templates: ProfileRecord[] | undefined;
  // Most recently used first; undefined until loaded.
  workspaces: WorkspaceRecord[] | undefined;
  // Every workspace's reference files, by id.
  library: Record<string, LibraryItem>;
  // The apps the user connected, by id.
  connectors: Record<string, ConnectorRecord>;
  // Undefined until loaded, so setup never flashes for someone who finished it.
  onboarding: Onboarding | undefined;
  display: Display;
  // Which notices the core makes; a kind left out keeps its default (D-124).
  notifications: Notifications;
  // The places updates go to, by id, undefined until read; and what each hears (D-130).
  places: Record<string, DestinationRecord> | undefined;
  updates: Updates;
  // New tasks start in Efficient mode (D-94), and with Milestones (D-95).
  efficientByDefault: boolean;
  milestonesByDefault: boolean;
  // What tries each milestone; unset is the lead's own model.
  checker: RoleSettings | undefined;
  // And with progress updates, unless in Efficient mode (D-141).
  updatesByDefault: boolean;
  // The level new work starts at (D-111); undefined until the user picks one, which reads as Auto.
  autonomyByDefault: EverydayAutonomy | undefined;
  // Of the tasks whose milestones were read, and each one written since.
  milestones: Record<string, MilestoneRecord>;
  // Feed's posts: the newest page, the pages read since and each one posted since (D-137).
  feed: Record<string, FeedPost>;
  // The newest post seen in Feed; undefined until the user first opens it.
  feedSeenAt: string | undefined;
  suggestions: boolean;
}

export const useApp = create<AppState>(() => ({
  connection: "connecting",
  harnesses: [],
  harnessStatuses: undefined,
  agents: {},
  departments: {},
  delegations: {},
  checks: {},
  outputs: {},
  pieces: {},
  limits: {},
  accounts: [],
  tasks: {},
  sessions: {},
  waiting: {},
  traces: {},
  liveText: {},
  traceErrors: {},
  view: { name: "home" },
  selection: [],
  back: [],
  forward: [],
  chiefId: undefined,
  focus: undefined,
  roomPositions: {},
  you: undefined,
  templates: undefined,
  workspaces: undefined,
  library: {},
  connectors: {},
  onboarding: undefined,
  display: {},
  notifications: {},
  places: undefined,
  updates: { routes: {}, resultPlaces: [] },
  efficientByDefault: false,
  milestonesByDefault: false,
  checker: undefined,
  updatesByDefault: false,
  autonomyByDefault: undefined,
  milestones: {},
  feed: {},
  feedSeenAt: undefined,
  suggestions: true,
}));

export function focusAgent(agentId: string | undefined): void {
  useApp.setState({ focus: agentId === undefined ? undefined : { agentId, at: Date.now() } });
}

const HISTORY_LIMIT = 50;

const sameView = (a: View, b: View) => JSON.stringify(a) === JSON.stringify(b);

// Like a browser: each new screen can be gone back to; going somewhere new drops what was ahead.
export function navigate(view: View): void {
  const { view: current, selection, back } = useApp.getState();
  if (sameView(current, view)) return;
  useApp.setState({
    view,
    back: [...back, { view: current, selection }].slice(-HISTORY_LIMIT),
    forward: [],
  });
}

export function goBack(): void {
  const { view, selection, back, forward } = useApp.getState();
  const to = back.at(-1);
  if (to === undefined) return;
  useApp.setState({
    ...to,
    back: back.slice(0, -1),
    forward: [{ view, selection }, ...forward],
  });
}

export function goForward(): void {
  const { view, selection, back, forward } = useApp.getState();
  const [to, ...rest] = forward;
  if (to === undefined) return;
  useApp.setState({ ...to, back: [...back, { view, selection }], forward: rest });
}

export function select(selection: string[]): void {
  useApp.setState({ selection });
}

export function useHarnessName(harness: string): string {
  return useApp(
    (state) => state.harnesses.find((known) => known.harness === harness)?.name ?? harness,
  );
}
